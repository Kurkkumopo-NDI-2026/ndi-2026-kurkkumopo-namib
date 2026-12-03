import { afterEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { resolvePort, start } from "./server.js";

describe("resolvePort", () => {
  it("defaults to 8080", () => {
    expect(resolvePort(undefined)).toBe(8080);
  });

  it("reads the given value", () => {
    expect(resolvePort("3000")).toBe(3000);
  });
});

describe("start", () => {
  let server: ReturnType<typeof start> | undefined;

  afterEach(() => {
    server?.close();
    vi.restoreAllMocks();
    vi.unstubAllEnvs();
  });

  it("serves the app on the PORT env var", async () => {
    vi.spyOn(console, "info").mockImplementation(() => {});
    vi.stubEnv("PORT", "0");
    server = start();
    await new Promise((resolve) => server!.once("listening", resolve));
    const { port } = server.address() as AddressInfo;

    const res = await fetch(`http://127.0.0.1:${port}/api/health`);

    expect(res.status).toBe(200);
  });
});
