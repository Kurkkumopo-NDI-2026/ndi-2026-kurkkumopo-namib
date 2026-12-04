import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { mountLogging } from "./logging.js";

function server() {
  const app = new Hono();
  mountLogging(app);
  app.get("/api/health", (c) => c.json({ status: "ok" }));
  app.get("/api/ok", (c) => c.json({ ok: true }));
  app.get("/api/crash", () => {
    throw new TypeError("crash for test");
  });
  app.get("/api/forbidden", () => {
    throw new HTTPException(403, { message: "forbidden" });
  });
  return app;
}

let out: ReturnType<typeof vi.spyOn>;
let err: ReturnType<typeof vi.spyOn>;

function lines(spy: ReturnType<typeof vi.spyOn>) {
  return spy.mock.calls.map((call) => JSON.parse(String(call[0])));
}

beforeEach(() => {
  out = vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("request log", () => {
  it("skips healthy health checks", async () => {
    await server().request("/api/health");
    expect(out).not.toHaveBeenCalled();
  });

  it("logs successful requests as info, without the query string", async () => {
    const res = await server().request("/api/ok?token=secret");

    expect(res.status).toBe(200);
    expect(lines(out)).toEqual([
      expect.objectContaining({
        level: "info",
        component: "api",
        msg: "GET /api/ok 200",
        method: "GET",
        path: "/api/ok",
        status: 200,
        durationMs: expect.any(Number),
      }),
    ]);
  });

  it("logs unknown routes as warnings", async () => {
    const res = await server().request("/api/nope");

    expect(res.status).toBe(404);
    expect(await res.json()).toEqual({ error: "not found" });
    expect(lines(out)).toEqual([expect.objectContaining({ level: "warn", path: "/api/nope", status: 404 })]);
  });

  it("keeps the status of HTTP exceptions", async () => {
    const res = await server().request("/api/forbidden");

    expect(res.status).toBe(403);
    expect(err).not.toHaveBeenCalled();
    expect(lines(out)).toEqual([expect.objectContaining({ level: "warn", status: 403 })]);
  });
});

describe("error handler", () => {
  it("logs the exception and answers 500", async () => {
    const res = await server().request("/api/crash");

    expect(res.status).toBe(500);
    expect(await res.json()).toEqual({ error: "internal error" });
    expect(lines(err)).toEqual([
      expect.objectContaining({
        level: "error",
        component: "api",
        msg: "crash for test",
        method: "GET",
        path: "/api/crash",
        error: "TypeError",
        stack: expect.stringContaining("crash for test"),
      }),
      expect.objectContaining({ level: "error", msg: "GET /api/crash 500", status: 500 }),
    ]);
  });
});
