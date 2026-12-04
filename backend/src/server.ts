import { serve } from "@hono/node-server";
import { clientAddress } from "./adapters/address.js";
import { upstreamInference } from "./adapters/inference.js";
import { openRuns } from "./adapters/runs.js";
import { createApp } from "./app.js";
import { readConfig } from "./config.js";
import { MiraGateway } from "./domain/gateway.js";
import { LinkRegistry } from "./domain/link.js";
import { log } from "./logger.js";
import type { RandomBytes, Schedule } from "./domain/ports.js";
import { Quota } from "./domain/quota.js";
import { Sessions } from "./domain/sessions.js";

const HOUR = 60 * 60 * 1000;

export function resolvePort(value: string | undefined): number {
  return value ? Number(value) : 8080;
}

const random: RandomBytes = (size) => crypto.getRandomValues(new Uint8Array(size));

const schedule: Schedule = (ms, run) => {
  const timer = setTimeout(run, ms);
  return () => clearTimeout(timer);
};

/** Wires the real clock, randomness, timers and network into the app, from the environment. */
export function start(port = resolvePort(process.env.PORT), env: NodeJS.ProcessEnv = process.env) {
  const config = readConfig(env);
  const gateway = new MiraGateway({
    sessions: new Sessions(random, Date.now),
    openings: new Quota(config.sessionsPerAddress, HOUR),
    perSession: new Quota(config.questionsPerSession, HOUR),
    perAddress: new Quota(config.questionsPerAddress, HOUR),
    inference: config.inference && upstreamInference(config.inference, fetch, schedule),
    clock: Date.now,
    onFailure: (detail) => log("error", "inference", `MIRA: model call failed, ${detail}`, { detail }),
  });
  const { app, injectWebSocket } = createApp({
    gateway,
    links: new LinkRegistry(random, schedule),
    allowedOrigins: config.allowedOrigins,
    address: clientAddress(config.trustProxy),
    runs: {
      store: openRuns(config.dbPath, Date.now),
      quota: new Quota(config.runsPerAddress, HOUR),
      clock: Date.now,
    },
    clientErrors: {
      quota: new Quota(config.clientErrorsPerAddress, HOUR),
      clock: Date.now,
    },
  });
  const server = serve({ fetch: app.fetch, port }, (info) => {
    log("info", "server", `backend listening on :${info.port}`, { port: info.port });
  });
  injectWebSocket(server);
  return server;
}
