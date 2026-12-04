import { Hono } from "hono";
import { mountMira, type ClientAddress } from "./adapters/http.js";
import type { MiraGateway } from "./domain/gateway.js";

export interface AppDeps {
  readonly gateway: MiraGateway;
  readonly allowedOrigins: readonly string[];
  readonly address: ClientAddress;
}

/** The HTTP surface of the backend. */
export function createApp(deps: AppDeps): Hono {
  const app = new Hono();
  app.get("/api/health", (c) => c.json({ status: "ok" }));
  mountMira(app, deps.gateway, deps.allowedOrigins, deps.address);
  return app;
}
