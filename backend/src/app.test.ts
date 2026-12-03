import { describe, expect, it } from "vitest";
import { app } from "./app.js";

describe("GET /api/health", () => {
  it("returns ok", async () => {
    const res = await app.request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("rejects other methods", async () => {
    const res = await app.request("/api/health", { method: "POST" });
    expect(res.status).toBe(404);
  });
});
