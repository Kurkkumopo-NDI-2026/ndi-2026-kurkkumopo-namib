import { createServer, type IncomingMessage, type Server, type ServerResponse } from "node:http";
import { type CallTool, noHeadquarters } from "./headquarters";
import { playLive } from "./live";
import type { PageContext } from "./pages";
import { respond } from "./routes";
import { Sessions } from "./sessions";

export interface ServerOptions {
  readonly sessions?: Sessions;
  readonly now?: () => number;
  readonly wait?: (ms: number) => Promise<void>;
  readonly headquarters?: CallTool;
}

const BODY_LIMIT = 4096;
const LIVE_PATH = "/drone/live";

export function pause(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

function header(request: IncomingMessage, name: string): string {
  return String(request.headers[name] ?? "");
}

function clientOf(request: IncomingMessage): string {
  const forwarded = header(request, "x-forwarded-for").split(",")[0].trim();
  return forwarded || String(request.socket.remoteAddress);
}

function siteOf(request: IncomingMessage): string {
  return `${header(request, "x-forwarded-proto") || "http"}://${header(request, "host") || "localhost"}`;
}

async function bodyOf(request: IncomingMessage): Promise<string> {
  let body = "";
  for await (const chunk of request) {
    body = `${body}${String(chunk)}`.slice(0, BODY_LIMIT);
  }
  return body;
}

async function answer(request: IncomingMessage, response: ServerResponse, options: Required<ServerOptions>): Promise<void> {
  const body = await bodyOf(request);
  const address = new URL(`http://terminal${request.url}`);
  const context: PageContext = { url: siteOf(request), color: address.searchParams.get("color") !== "0" };
  const game = options.sessions.gameOf(clientOf(request), options.now());
  response.setHeader("Content-Type", "text/plain; charset=utf-8");
  response.setHeader("Cache-Control", "no-store");
  if (address.pathname === LIVE_PATH) {
    response.writeHead(200);
    await playLive(game, context, (chunk) => response.write(chunk), options.wait);
    response.end();
    return;
  }
  const visit = { method: String(request.method), path: address.pathname, form: new URLSearchParams(body) };
  const reply = await respond(game, visit, context, options.headquarters);
  response.writeHead(reply.status);
  response.end(`${reply.lines.join("\n")}\n`);
}

export function terminalServer(options: ServerOptions = {}): Server {
  const settled: Required<ServerOptions> = {
    sessions: options.sessions ?? new Sessions(),
    now: options.now ?? Date.now,
    wait: options.wait ?? pause,
    headquarters: options.headquarters ?? noHeadquarters,
  };
  return createServer((request, response) => {
    void answer(request, response, settled);
  });
}
