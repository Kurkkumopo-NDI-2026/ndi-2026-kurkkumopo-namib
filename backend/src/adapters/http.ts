import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import type { ContentfulStatusCode } from "hono/utils/http-status";
import type { MiraGateway } from "../domain/gateway.js";
import type { FallbackReason, MiraReply } from "../domain/mira.js";

/** A question, its snapshot, three exchanges and a projection to conclude on fit well within this. */
export const MAX_BODY_BYTES = 16 * 1024;

/** Who is calling, to count the quotas per address. */
export type ClientAddress = (c: Context) => string;

const STATUS: Readonly<Record<FallbackReason, ContentfulStatusCode>> = {
  disabled: 200,
  upstream: 200,
  invalid_reply: 200,
  session: 401,
  invalid_request: 400,
  quota: 429,
};

function fallback(c: Context, reason: FallbackReason) {
  const reply: MiraReply = { kind: "fallback", reason };
  return c.json(reply, STATUS[reason]);
}

function bearer(c: Context): string {
  const header = c.req.header("authorization") ?? "";
  return header.startsWith("Bearer ") ? header.slice("Bearer ".length).trim() : "";
}

/** `POST /api/session` and `POST /api/mira`, open to the origins of the game. */
export function mountMira(app: Hono, gateway: MiraGateway, allowedOrigins: readonly string[], address: ClientAddress) {
  const fromGame = cors({
    origin: [...allowedOrigins],
    allowMethods: ["POST"],
    allowHeaders: ["authorization", "content-type"],
  });
  app.use("/api/session", fromGame);
  app.use("/api/mira", fromGame);

  app.post("/api/session", (c) => {
    const token = gateway.openSession(address(c));
    return token === null ? fallback(c, "quota") : c.json({ token });
  });

  app.post(
    "/api/mira",
    bodyLimit({ maxSize: MAX_BODY_BYTES, onError: (c) => fallback(c, "invalid_request") }),
    async (c) => {
      const body: unknown = await c.req.json().catch(() => null);
      const reply = await gateway.ask(bearer(c), address(c), body);
      return reply.kind === "fallback" ? fallback(c, reply.reason) : c.json(reply);
    },
  );
}
