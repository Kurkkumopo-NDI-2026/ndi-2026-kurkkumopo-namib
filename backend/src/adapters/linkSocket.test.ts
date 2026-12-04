import { serve, type ServerType } from "@hono/node-server";
import type { AddressInfo } from "node:net";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createApp } from "../app.js";
import { MiraGateway } from "../domain/gateway.js";
import { LINK_CLOSED, LinkRegistry } from "../domain/link.js";
import { Quota } from "../domain/quota.js";
import { Sessions } from "../domain/sessions.js";

const ORIGIN = "http://localhost:5173";

function backend() {
  const links = new LinkRegistry((size) => new Uint8Array(size).fill(2), () => () => {});
  const gateway = new MiraGateway({
    sessions: new Sessions((size) => new Uint8Array(size), () => 0),
    openings: new Quota(1, 1000),
    perSession: new Quota(1, 1000),
    perAddress: new Quota(1, 1000),
    inference: null,
    clock: () => 0,
    onFailure: () => {},
  });
  const { app, injectWebSocket } = createApp({ gateway, links, allowedOrigins: [ORIGIN], address: () => "10.0.0.1", runs: { store: null, quota: new Quota(1, 1000), clock: () => 0 }, clientErrors: { quota: new Quota(1, 1000), clock: () => 0 } });
  return { app, injectWebSocket, links };
}

/** Collects the messages of a socket, and waits for the next one. */
function inbox(socket: WebSocket) {
  const received: unknown[] = [];
  let wake = () => {};
  socket.addEventListener("message", (event) => {
    received.push(JSON.parse(String(event.data)));
    wake();
  });
  return async (count: number) => {
    while (received.length < count) {
      await new Promise<void>((resolve) => (wake = resolve));
    }
    return received.slice(0, count);
  };
}

describe("GET /api/link", () => {
  let server: ServerType | undefined;

  beforeEach(() => {
    vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  });

  afterEach(() => {
    server?.close();
    vi.restoreAllMocks();
  });

  async function connect() {
    const { app, injectWebSocket, links } = backend();
    server = serve({ fetch: app.fetch, port: 0 });
    injectWebSocket(server);
    await new Promise((resolve) => server!.once("listening", resolve));
    const socket = new WebSocket(`ws://127.0.0.1:${(server.address() as AddressInfo).port}/api/link`);
    return { socket, next: inbox(socket), links };
  }

  it("pairs the tab, relays a request and its answer, and unpairs it on close", async () => {
    const { socket, next, links } = await connect();

    expect(await next(1)).toEqual([{ type: "paired", code: "CCCCCC" }]);
    const outcome = links.find("CCCCCC")!.request("etat_robots", {});
    const [, request] = await next(2);
    expect(request).toEqual({ type: "request", id: "1", tool: "etat_robots", args: {} });

    socket.send(new Uint8Array([1, 2]));
    socket.send(JSON.stringify({ type: "response", id: "1", ok: true, data: { robots: [] } }));
    await expect(outcome).resolves.toEqual({ ok: true, data: { robots: [] } });

    const waiting = links.find("CCCCCC")!.request("etat_robots", {});
    await next(3);
    socket.close();
    await expect(waiting).resolves.toEqual({ ok: false, error: LINK_CLOSED });
    expect(links.find("CCCCCC")).toBeUndefined();
  });

  it("refuses a page of another origin", async () => {
    const res = await backend().app.request("/api/link", { headers: { origin: "https://elsewhere.test", upgrade: "websocket" } });
    expect(res.status).toBe(403);
  });
});
