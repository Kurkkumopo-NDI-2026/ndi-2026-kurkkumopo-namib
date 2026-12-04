import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import { Hono } from "hono";
import { afterEach, describe, expect, it } from "vitest";
import { NO_REPLY, LinkRegistry, type GameLink, type ToGame } from "../domain/link.js";
import { TOOLS } from "../domain/tools.js";
import { mountMcp, NOT_PAIRED } from "./mcp.js";

type Answer = { ok: true; data: unknown } | { ok: false; error: string } | "silent";

/** A backend with one game tab paired under AAAAAA, which answers each request with `answer`. */
function backend(answer: (tool: string, args: unknown) => Answer) {
  const timers: (() => void)[] = [];
  const links = new LinkRegistry(
    (size) => new Uint8Array(size),
    (_ms, run) => {
      timers.push(run);
      return () => {};
    },
  );
  const seen: ToGame[] = [];
  const link: GameLink = links.open((message) => {
    seen.push(message);
    if (message.type !== "request") {
      return;
    }
    const reply = answer(message.tool, message.args);
    queueMicrotask(() => {
      if (reply === "silent") {
        timers.forEach((run) => run());
      } else {
        link.receive(JSON.stringify({ type: "response", id: message.id, ...reply }));
      }
    });
  });
  const app = new Hono();
  mountMcp(app, links);
  return { app, seen };
}

const clients: Client[] = [];

afterEach(async () => {
  await Promise.all(clients.splice(0).map((client) => client.close()));
});

async function connect(app: Hono, headers: Record<string, string> = { authorization: "Bearer AAAAAA" }) {
  const transport = new StreamableHTTPClientTransport(new URL("http://backend.test/api/mcp"), {
    requestInit: { headers },
    fetch: async (url, init) => app.request(String(url), init),
  });
  const client = new Client({ name: "qg-test", version: "1.0.0" });
  await client.connect(transport);
  clients.push(client);
  return client;
}

describe("/api/mcp", () => {
  it("lists the six tools with their French descriptions and whether they act", async () => {
    const client = await connect(backend(() => ({ ok: true, data: null })).app);

    const { tools } = await client.listTools();

    expect(tools.map((tool) => tool.name)).toEqual(TOOLS.map((tool) => tool.name));
    const standby = tools.find((tool) => tool.name === "basculer_veille")!;
    expect(standby.description).toContain("veille");
    expect(standby.annotations).toMatchObject({ readOnlyHint: false });
    expect(standby.inputSchema).toMatchObject({ required: ["appareil", "veille"] });
    expect(tools.find((tool) => tool.name === "etat_robots")!.annotations).toMatchObject({ readOnlyHint: true });
    expect(client.getInstructions()).toContain("fenêtre satellite");
  });

  it("relays a call to the game tab and returns its data", async () => {
    const { app, seen } = backend(() => ({ ok: true, data: { robots: [{ id: "mule", battery: 80 }] } }));
    const client = await connect(app, { "x-pairing-code": "aaaaaa" });

    const result = await client.callTool({ name: "etat_robots", arguments: {} });

    expect(seen.at(-1)).toEqual({ type: "request", id: "1", tool: "etat_robots", args: {} });
    expect(result).toMatchObject({ content: [{ type: "text", text: '{"robots":[{"id":"mule","battery":80}]}' }] });
    expect(result.isError).toBeFalsy();
  });

  it("passes on a refusal of the game", async () => {
    const client = await connect(backend(() => ({ ok: false, error: "Hors fenêtre satellite" })).app);

    const result = await client.callTool({ name: "envoyer_ordre", arguments: { ordre: "demarrer_groupe" } });

    expect(result).toMatchObject({ isError: true, content: [{ type: "text", text: "Hors fenêtre satellite" }] });
  });

  it("says when the game does not answer in time", async () => {
    const client = await connect(backend(() => "silent").app);

    const result = await client.callTool({ name: "lire_vigilance", arguments: {} });

    expect(result).toMatchObject({ isError: true, content: [{ type: "text", text: NO_REPLY }] });
  });

  it("checks the arguments before asking the game", async () => {
    const { app, seen } = backend(() => ({ ok: true, data: null }));
    const client = await connect(app);

    const result = await client.callTool({ name: "basculer_veille", arguments: { appareil: "frigo", veille: true } });

    expect(result.isError).toBe(true);
    expect(seen.filter((message) => message.type === "request")).toEqual([]);
  });

  it.each(["GET", "DELETE"])("has no stream nor session to %s", async (method) => {
    const res = await backend(() => ({ ok: true, data: null })).app.request("/api/mcp", { method });

    expect(res.status).toBe(405);
    expect(res.headers.get("allow")).toBe("POST");
  });

  it.each([
    ["no code", {}],
    ["a code no game is paired to", { authorization: "Bearer ZZZZZZ" }],
  ])("refuses a client with %s", async (_, headers) => {
    const { app } = backend(() => ({ ok: true, data: null }));

    const res = await app.request("/api/mcp", { method: "POST", headers: { "content-type": "application/json", ...headers }, body: "{}" });

    expect(res.status).toBe(401);
    expect(await res.json()).toMatchObject({ error: { message: NOT_PAIRED } });
  });
});
