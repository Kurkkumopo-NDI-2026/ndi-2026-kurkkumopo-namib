import type { Context, Hono } from "hono";
import { bodyLimit } from "hono/body-limit";
import { cors } from "hono/cors";
import { runSchema } from "../domain/runs.js";
import type { Quota } from "../domain/quota.js";
import { DatabaseError } from "./database.js";
import type { ClientAddress } from "./http.js";
import type { RunStore } from "./runs.js";

export const BEST_RUNS = 10;

const MAX_RUN_BYTES = 1024;

export interface RunDeps {
  readonly store: RunStore | null;
  readonly quota: Quota;
  readonly clock: () => number;
}

function unavailable(c: Context) {
  return c.json({ error: "database unavailable" }, 503);
}

function withStore<T>(c: Context, store: RunStore | null, work: (store: RunStore) => T, answer: (result: T) => Response) {
  if (store === null) return unavailable(c);
  try {
    return answer(work(store));
  } catch (err) {
    if (err instanceof DatabaseError) return unavailable(c);
    throw err;
  }
}

export function mountRuns(app: Hono, deps: RunDeps, allowedOrigins: readonly string[], address: ClientAddress) {
  const fromGame = cors({ origin: [...allowedOrigins], allowMethods: ["GET", "POST"], allowHeaders: ["content-type"] });
  app.use("/api/runs", fromGame);
  app.use("/api/runs/*", fromGame);

  app.post(
    "/api/runs",
    bodyLimit({ maxSize: MAX_RUN_BYTES, onError: (c) => c.json({ error: "invalid run" }, 400) }),
    async (c) => {
      if (!deps.quota.take(address(c), deps.clock())) return c.json({ error: "too many runs" }, 429);
      const parsed = runSchema.safeParse(await c.req.json().catch(() => null));
      if (!parsed.success) return c.json({ error: "invalid run" }, 400);
      return withStore(
        c,
        deps.store,
        (store) => store.add(parsed.data),
        (id) => c.json({ id }, 201),
      );
    },
  );

  app.get("/api/runs/best", (c) =>
    withStore(
      c,
      deps.store,
      (store) => store.best(BEST_RUNS),
      (runs) => c.json({ runs }),
    ),
  );
}
