import { createNodeWebSocket } from "@hono/node-ws";
import { Hono } from "hono";
import { type ClientErrorDeps, mountClientErrors } from "./adapters/clientErrorsHttp.js";
import { mountMira, type ClientAddress } from "./adapters/http.js";
import { mountLink } from "./adapters/linkSocket.js";
import { mountLogging } from "./adapters/logging.js";
import { mountMcp } from "./adapters/mcp.js";
import { mountRuns, type RunDeps } from "./adapters/runsHttp.js";
import type { MiraGateway } from "./domain/gateway.js";
import type { LinkRegistry } from "./domain/link.js";

export interface AppDeps {
  readonly gateway: MiraGateway;
  readonly links: LinkRegistry;
  readonly allowedOrigins: readonly string[];
  readonly address: ClientAddress;
  readonly runs: RunDeps;
  readonly clientErrors: ClientErrorDeps;
}

/** The HTTP surface of the backend, and the hook that adds its WebSocket to a Node server. */
export function createApp(deps: AppDeps) {
  const app = new Hono();
  mountLogging(app);
  const { upgradeWebSocket, injectWebSocket } = createNodeWebSocket({ app });
  app.get("/api/health", (c) => c.json({ status: "ok" }));
  mountMira(app, deps.gateway, deps.allowedOrigins, deps.address);
  mountLink(app, upgradeWebSocket, deps.links, deps.allowedOrigins);
  mountMcp(app, deps.links);
  mountRuns(app, deps.runs, deps.allowedOrigins, deps.address);
  mountClientErrors(app, deps.clientErrors, deps.allowedOrigins, deps.address);
  return { app, injectWebSocket };
}
