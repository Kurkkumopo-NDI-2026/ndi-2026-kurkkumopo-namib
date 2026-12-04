import type { Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { clientErrorSchema } from "../domain/clientErrors.js";
import type { Quota } from "../domain/quota.js";
import { log } from "../logger.js";
import type { ClientAddress } from "./http.js";

const MAX_REPORT_BYTES = 4 * 1024;
const MAX_USER_AGENT_CHARS = 200;

export interface ClientErrorDeps {
  readonly quota: Quota;
  readonly clock: () => number;
}

export function mountClientErrors(
  app: Hono,
  deps: ClientErrorDeps,
  allowedOrigins: readonly string[],
  address: ClientAddress,
) {
  app.use(
    "/api/client-errors",
    cors({ origin: [...allowedOrigins], allowMethods: ["POST"], allowHeaders: ["content-type"] }),
  );

  app.post(
    "/api/client-errors",
    bodyLimit({ maxSize: MAX_REPORT_BYTES, onError: (c) => c.json({ error: "invalid report" }, 400) }),
    async (c) => {
      if (!deps.quota.take(address(c), deps.clock())) return c.json({ error: "too many reports" }, 429);
      const parsed = clientErrorSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: "invalid report" }, 400);
      const { message, ...fields } = parsed.data;
      log("error", "frontend", message, {
        ...fields,
        userAgent: c.req.header("user-agent")?.slice(0, MAX_USER_AGENT_CHARS),
      });
      return c.body(null, 204);
    },
  );
}
