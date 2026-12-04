import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StreamableHTTPClientTransport } from "@modelcontextprotocol/sdk/client/streamableHttp.js";
import type { AddressInfo } from "node:net";
import { afterEach, expect, it, vi } from "vitest";
import { start } from "../server.js";
import { connectFakeGame } from "./client.js";

let server: ReturnType<typeof start> | undefined;
let game: WebSocket | undefined;
let client: Client | undefined;

afterEach(async () => {
  await client?.close();
  game?.close();
  server?.close();
  vi.restoreAllMocks();
});

it("pairs with the backend and answers the QG over MCP, end to end", async () => {
  vi.spyOn(process.stdout, "write").mockImplementation(() => true);
  server = start(0, {});
  await new Promise((resolve) => server!.once("listening", resolve));
  const base = `127.0.0.1:${(server.address() as AddressInfo).port}`;

  const code = await new Promise<string>((resolve) => {
    game = connectFakeGame(`ws://${base}/api/link`, resolve);
  });
  client = new Client({ name: "qg-test", version: "1.0.0" });
  await client.connect(
    new StreamableHTTPClientTransport(new URL(`http://${base}/api/mcp`), {
      requestInit: { headers: { authorization: `Bearer ${code}` } },
    }),
  );

  const robots = await client.callTool({ name: "etat_robots", arguments: {} });
  const refused = await client.callTool({ name: "envoyer_ordre", arguments: { ordre: "choisir", crise: 9, option: 0 } });

  expect(code).toHaveLength(6);
  expect(robots).toMatchObject({ content: [{ type: "text", text: expect.stringContaining("Mule QrX16") }] });
  expect(refused).toMatchObject({ isError: true, content: [{ type: "text", text: "Aucune crise n°9 ouverte." }] });
});
