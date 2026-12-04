import { Hono } from "hono";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Quota } from "../domain/quota.js";
import { WON } from "../testing/runs.js";
import { DatabaseError } from "./database.js";
import { openRuns, type RunStore } from "./runs.js";
import { BEST_RUNS, mountRuns } from "./runsHttp.js";

const ORIGIN = "http://localhost:5173";

function server(store: RunStore | null, runsPerAddress = 5) {
  const app = new Hono();
  mountRuns(app, { store, quota: new Quota(runsPerAddress, 1000), clock: () => 0 }, [ORIGIN], () => "10.0.0.1");
  return app;
}

function post(body: unknown) {
  return {
    method: "POST",
    body: typeof body === "string" ? body : JSON.stringify(body),
    headers: { "content-type": "application/json" },
  };
}

function failing(error: Error): RunStore {
  const fail = () => {
    throw error;
  };
  return { add: fail, best: fail } as unknown as RunStore;
}

beforeEach(() => {
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("POST /api/runs", () => {
  it("records a finished mission", async () => {
    const store = openRuns(":memory:", () => 0)!;

    const res = await server(store).request("/api/runs", post(WON));

    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 1 });
    expect(store.best(1)).toEqual([expect.objectContaining(WON)]);
  });

  it.each([
    ["a run with an unknown field", { ...WON, cheat: true }],
    ["a running mission", { ...WON, outcome: "running" }],
    ["a negative score", { ...WON, score: -1 }],
    ["something that is not JSON", "{oops"],
    ["a body too large", { ...WON, padding: "x".repeat(2048) }],
  ])("refuses %s", async (_, body) => {
    const res = await server(openRuns(":memory:", () => 0)).request("/api/runs", post(body));

    expect(res.status).toBe(400);
    expect(await res.json()).toEqual({ error: "invalid run" });
  });

  it("refuses an address that sent too many runs", async () => {
    const app = server(openRuns(":memory:", () => 0), 1);
    await app.request("/api/runs", post(WON));

    const res = await app.request("/api/runs", post(WON));

    expect(res.status).toBe(429);
    expect(await res.json()).toEqual({ error: "too many runs" });
  });

  it("answers 503 without a database", async () => {
    const res = await server(null).request("/api/runs", post(WON));

    expect(res.status).toBe(503);
    expect(await res.json()).toEqual({ error: "database unavailable" });
  });

  it("answers 503 when the query fails", async () => {
    const res = await server(failing(new DatabaseError("disk I/O error"))).request("/api/runs", post(WON));

    expect(res.status).toBe(503);
  });

  it("lets other errors through", async () => {
    const res = await server(failing(new TypeError("bug"))).request("/api/runs", post(WON));

    expect(res.status).toBe(500);
  });

  it("allows the origins of the game", async () => {
    const res = await server(null).request("/api/runs", {
      method: "OPTIONS",
      headers: { origin: ORIGIN, "access-control-request-method": "POST" },
    });

    expect(res.headers.get("access-control-allow-origin")).toBe(ORIGIN);
  });
});

describe("GET /api/runs/best", () => {
  it("lists the best runs, at most ten", async () => {
    const store = openRuns(":memory:", () => 0)!;
    for (let score = 0; score < BEST_RUNS + 2; score += 1) store.add({ ...WON, score });

    const res = await server(store).request("/api/runs/best");
    const { runs } = (await res.json()) as { runs: { score: number }[] };

    expect(res.status).toBe(200);
    expect(runs).toHaveLength(BEST_RUNS);
    expect(runs[0].score).toBe(BEST_RUNS + 1);
  });

  it("answers 503 without a database or when the query fails", async () => {
    expect((await server(null).request("/api/runs/best")).status).toBe(503);
    expect((await server(failing(new DatabaseError("locked"))).request("/api/runs/best")).status).toBe(503);
  });
});
