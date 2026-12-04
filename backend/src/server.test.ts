import { afterEach, describe, expect, it, vi } from "vitest";
import type { AddressInfo } from "node:net";
import { SNAPSHOT } from "./testing/snapshot.js";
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

  async function listen(env: NodeJS.ProcessEnv = {}) {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    server = start(0, env);
    await new Promise((resolve) => server!.once("listening", resolve));
    return `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  }

  async function askMira(base: string) {
    const { token } = (await (await fetch(`${base}/api/session`, { method: "POST" })).json()) as { token: string };
    const res = await fetch(`${base}/api/mira`, {
      method: "POST",
      headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
      body: JSON.stringify({ question: "Eau ?", snapshot: SNAPSHOT }),
    });
    return res.json();
  }

  it("serves the app on the PORT env var", async () => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
    vi.stubEnv("PORT", "0");
    server = start();
    await new Promise((resolve) => server!.once("listening", resolve));
    const { port } = server.address() as AddressInfo;

    const res = await fetch(`http://127.0.0.1:${port}/api/health`);

    expect(res.status).toBe(200);
  });

  it("keeps MIRA scripted without INFERENCE_URL", async () => {
    const base = await listen();
    await expect(askMira(base)).resolves.toEqual({ kind: "fallback", reason: "disabled" });
  });

  it("relays MIRA to INFERENCE_URL and logs an error when it cannot be reached", async () => {
    const stderr = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
    const base = await listen({ INFERENCE_URL: "http://127.0.0.1:1/v1" });

    await expect(askMira(base)).resolves.toEqual({ kind: "fallback", reason: "upstream" });
    const logged = stderr.mock.calls.map((call) => JSON.parse(String(call[0])));
    expect(logged).toContainEqual(
      expect.objectContaining({ level: "error", component: "inference", msg: expect.stringContaining("MIRA: model call failed, unavailable") }),
    );
  });
});
