import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { WebStandardStreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js";
import type { CallToolResult } from "@modelcontextprotocol/sdk/types.js";
import type { Context, Hono } from "hono";
import type { GameLink, LinkRegistry, ToolOutcome } from "../domain/link.js";
import { TOOLS } from "../domain/tools.js";

export const NOT_PAIRED = "Aucun jeu MIRAGE n'est appairé à ce code";

const INSTRUCTIONS =
  "Serveur du QG de MIRAGE : Stéphane est seul dans le Namib pour un raid de quatre jours. " +
  "Les outils de lecture rendent l'état du jeu en JSON. Les actions sont des propositions : " +
  "Stéphane les valide ou les refuse dans le jeu, et depuis le QG elles ne partent que pendant " +
  "une fenêtre satellite, avec du retard. Un refus du jeu est rendu tel quel.";

function result(outcome: ToolOutcome): CallToolResult {
  return outcome.ok
    ? { content: [{ type: "text", text: JSON.stringify(outcome.data) }] }
    : { content: [{ type: "text", text: outcome.error }], isError: true };
}

/** The MCP server of one game tab: each tool call is relayed to the tab and its answer returned. */
export function mcpServer(link: GameLink): McpServer {
  const server = new McpServer({ name: "mirage", version: "1.0.0" }, { instructions: INSTRUCTIONS });
  for (const tool of TOOLS) {
    server.registerTool(
      tool.name,
      {
        title: tool.title,
        description: tool.description,
        inputSchema: tool.input,
        annotations: { readOnlyHint: tool.kind === "read", destructiveHint: false, openWorldHint: false },
      },
      async (args) => result(await link.request(tool.name, args)),
    );
  }
  return server;
}

/** The pairing code shown on the Minitel, as `Authorization: Bearer <code>` or `X-Pairing-Code: <code>`. */
function pairingCodeOf(c: Context): string {
  const authorization = c.req.header("authorization") ?? "";
  if (authorization.startsWith("Bearer ")) {
    return authorization.slice("Bearer ".length);
  }
  return c.req.header("x-pairing-code") ?? "";
}

/**
 * `/api/mcp`: streamable HTTP, stateless, answers in plain JSON. Each request gets its own
 * server bound to the tab of its pairing code, so nothing is kept between two requests.
 * Without sessions there is no stream to open nor session to end: GET and DELETE get a 405.
 */
export function mountMcp(app: Hono, links: LinkRegistry) {
  app.on(["GET", "DELETE"], "/api/mcp", (c) => c.text("Method Not Allowed", 405, { allow: "POST" }));
  app.post("/api/mcp", async (c) => {
    const link = links.find(pairingCodeOf(c));
    if (!link) {
      return c.json({ jsonrpc: "2.0", error: { code: -32001, message: NOT_PAIRED }, id: null }, 401);
    }
    const server = mcpServer(link);
    const transport = new WebStandardStreamableHTTPServerTransport({ enableJsonResponse: true });
    await server.connect(transport);
    try {
      return await transport.handleRequest(c.req.raw);
    } finally {
      await server.close();
    }
  });
}
