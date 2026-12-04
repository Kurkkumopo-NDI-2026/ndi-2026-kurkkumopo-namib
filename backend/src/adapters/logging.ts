import type { Hono } from "hono";
import { HTTPException } from "hono/http-exception";
import { levelForStatus, log } from "../logger.js";

export function mountLogging(app: Hono) {
  app.use("*", async (c, next) => {
    const started = performance.now();
    await next();
    const { method, path } = c.req;
    const { status } = c.res;
    if (path === "/api/health" && status < 400) return;
    log(levelForStatus(status), "api", `${method} ${path} ${status}`, {
      method,
      path,
      status,
      durationMs: Math.round(performance.now() - started),
    });
  });

  app.onError((err, c) => {
    if (err instanceof HTTPException) return err.getResponse();
    log("error", "api", err.message, {
      method: c.req.method,
      path: c.req.path,
      error: err.name,
      stack: err.stack,
    });
    return c.json({ error: "internal error" }, 500);
  });

  app.notFound((c) => c.json({ error: "not found" }, 404));
}
