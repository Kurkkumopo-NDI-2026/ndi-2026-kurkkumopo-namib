import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Quota } from "../domain/quota.js";
import { mountClientErrors } from "./clientErrorsHttp.js";

const ORIGIN = "http://localhost:5173";

const REPORT = {
  kind: "error",
  message: "TypeError: mission.objectives is undefined",
  page: "/",
  source: "https://kurkkumopo.info/assets/index.js",
  line: 12,
  column: 34,
  stack: "TypeError: mission.objectives is undefined\n    at frame (index.js:12:34)",
};

function server(reportsPerAddress = 5) {
  const app = new Hono();
  mountClientErrors(app, { quota: new Quota(reportsPerAddress, 1000), clock: () => 0 }, [ORIGIN], () => "10.0.0.1");
  return app;
}

function post(body: unknown, headers: Record<string, string> = {}) {
  return {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json", ...headers },
  };
}

let err: ReturnType<typeof vi.spyOn>;

function logged() {
  return err.mock.calls.map((call) => JSON.parse(String(call[0])));
}

beforeEach(() => {
  err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/client-errors", () => {
  it("logs the browser error for the frontend component", async () => {
    const res = await server().request("/api/client-errors", post(REPORT, { "user-agent": "Firefox/140" }));

    expect(res.status).toBe(204);
    expect(logged()).toEqual([
      expect.objectContaining({
        level: "error",
        component: "frontend",
        msg: "TypeError: mission.objectives is undefined",
        kind: "error",
        page: "/",
        source: REPORT.source,
        line: 12,
        column: 34,
        stack: REPORT.stack,
        userAgent: "Firefox/140",
      }),
    ]);
  });

  it("takes a rejected promise with only a message", async () => {
    const res = await server().request("/api/client-errors", post({ kind: "unhandledrejection", message: "boom", page: "/" }));

    expect(res.status).toBe(204);
    expect(logged()).toEqual([expect.objectContaining({ kind: "unhandledrejection", msg: "boom" })]);
  });

  it("cuts a long user agent", async () => {
    await server().request("/api/client-errors", post(REPORT, { "user-agent": "x".repeat(500) }));

    expect(logged()[0].userAgent).toHaveLength(200);
  });

  it.each([
    ["an unknown field", { ...REPORT, extra: 1 }],
    ["an unknown kind", { ...REPORT, kind: "warning" }],
    ["an empty message", { ...REPORT, message: "" }],
    ["something that is not JSON", "{oops"],
    ["a body too large", { ...REPORT, stack: "x".repeat(5000) }],
  ])("refuses %s without logging it", async (_, body) => {
    const res = await server().request("/api/client-errors", post(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid report" });
    expect(err).not.toHaveBeenCalled();
  });

  it("refuses an address that sent too many reports", async () => {
    const app = server(1);
    await app.request("/api/client-errors", post(REPORT));

    const res = await app.request("/api/client-errors", post(REPORT));

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too many reports" });
    expect(logged()).toHaveLength(1);
  });

  it("allows the origins of the game", async () => {
    const res = await server().request("/api/client-errors", {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "POST" },
    });

    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});
