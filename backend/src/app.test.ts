import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "./app.js";
import { MiraGateway } from "./domain/gateway.js";
import { LinkRegistry } from "./domain/link.js";
import type { Inference } from "./domain/inference.js";
import { Quota } from "./domain/quota.js";
import { Sessions } from "./domain/sessions.js";
import { SNAPSHOT } from "./testing/snapshot.js";

const ORIGIN = "http://localhost:5173";

beforeEach(() => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

function app(inference: Inference | null, openings = 5) {
  let draw = 0;
  const gateway = new MiraGateway({
    sessions: new Sessions((size) => new Uint8Array(size).fill(draw++), () => 0),
    openings: new Quota(openings, 1000),
    perSession: new Quota(1, 1000),
    perAddress: new Quota(5, 1000),
    inference,
    clock: () => 0,
    onFailure: () => {},
  });
  const links = new LinkRegistry((size) => new Uint8Array(size), () => () => {});
  return createApp({ gateway, links, allowedOrigins: [ORIGIN], address: () => "10.0.0.1", runs: { store: null, quota: new Quota(1, 1000), clock: () => 0 }, clientErrors: { quota: new Quota(1, 1000), clock: () => 0 } }).app;
}

const answering: Inference = async () => ({ ok: true, completion: { text: "9 litres.", toolCall: null } });

function post(body: unknown, headers: Record<string, string> = {}) {
  return { method: "POST", body: typeof body === "string" ? body : JSON.stringify(body), headers: { "content-type": "application/json", ...headers } };
}

async function session(server: ReturnType<typeof app>) {
  const res = await server.request("/api/session", { method: "POST" });
  return ((await res.json()) as { token: string }).token;
}

describe("GET /api/health", () => {
  it("returns ok", async () => {
    const res = await app(null).request("/api/health");
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: "ok" });
  });

  it("rejects other methods", async () => {
    const res = await app(null).request("/api/health", { method: "POST" });
    expect(res.status).toBe(404);
  });
});

describe("POST /api/session", () => {
  it("gives a token, then refuses once the address opened too many", async () => {
    const server = app(answering, 1);
    const first = await server.request("/api/session", { method: "POST" });
    const second = await server.request("/api/session", { method: "POST" });

    expect(first.status).toBe(200);
    expect(await first.json()).toEqual({ token: expect.any(String) });
    expect(second.status).toBe(429);
    expect(await second.json()).toEqual({ kind: "fallback", reason: "quota" });
  });

  it("opens to the origins of the game only", async () => {
    const server = app(answering);
    const allowed = await server.request("/api/session", { method: "OPTIONS", headers: { origin: ORIGIN, "access-control-request-method": "POST" } });
    const other = await server.request("/api/session", { method: "POST", headers: { origin: "https://elsewhere.test" } });

    expect(allowed.headers.get("access-control-allow-origin")).toBe(ORIGIN);
    expect(other.headers.get("access-control-allow-origin")).toBeNull();
  });
});

describe("POST /api/mira", () => {
  it("answers with the token of a session", async () => {
    const server = app(answering);
    const token = await session(server);

    const res = await server.request("/api/mira", post({ question: "Eau ?", snapshot: SNAPSHOT }, { authorization: `Bearer ${token}` }));

    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kind: "answer", text: "9 litres." });
  });

  it("passes on a proposed order", async () => {
    const proposing = vi.fn<Inference>().mockResolvedValue({
      ok: true,
      completion: { text: null, toolCall: { name: "basculer_veille", arguments: '{"appareil":"lab","veille":true}' } },
    });
    const server = app(proposing);
    const token = await session(server);

    const res = await server.request("/api/mira", post({ question: "Économise", snapshot: SNAPSHOT }, { authorization: `Bearer ${token}` }));

    expect(await res.json()).toEqual({ kind: "tool", tool: "basculer_veille", args: { appareil: "lab", veille: true } });
  });

  it("falls back with 200 when no model is configured", async () => {
    const res = await app(null).request("/api/mira", post({}));
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ kind: "fallback", reason: "disabled" });
  });

  it("falls back with 401 without a valid token", async () => {
    const res = await app(answering).request("/api/mira", post({ question: "Eau ?", snapshot: SNAPSHOT }, { authorization: "Basic abc" }));
    expect(res.status).toBe(401);
    expect(await res.json()).toEqual({ kind: "fallback", reason: "session" });
  });

  it("falls back with 400 on a body that is not JSON", async () => {
    const server = app(answering);
    const token = await session(server);
    const res = await server.request("/api/mira", post("{", { authorization: `Bearer ${token}` }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ kind: "fallback", reason: "invalid_request" });
  });

  it("falls back with 400 on a body too large", async () => {
    const server = app(answering);
    const token = await session(server);
    const res = await server.request("/api/mira", post({ question: "x".repeat(9000) }, { authorization: `Bearer ${token}` }));
    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ kind: "fallback", reason: "invalid_request" });
  });

  it("falls back with 429 over the quota", async () => {
    const server = app(answering);
    const token = await session(server);
    const ask = () => server.request("/api/mira", post({ question: "Eau ?", snapshot: SNAPSHOT }, { authorization: `Bearer ${token}` }));
    await ask();
    const res = await ask();
    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ kind: "fallback", reason: "quota" });
  });
});
