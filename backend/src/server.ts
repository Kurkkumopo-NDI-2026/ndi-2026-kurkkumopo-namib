import { serve } from "@hono/node-server";
import { app } from "./app.js";

export function resolvePort(value: string | undefined): number {
  return value ? Number(value) : 8080;
}

export function start(port = resolvePort(process.env.PORT)) {
  return serve({ fetch: app.fetch, port }, (info) => {
    console.info(`backend listening on :${info.port}`);
  });
}
