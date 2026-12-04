import type { Delay } from "./gateway";

/** What a tool called by the QG gives back: data, or why it was refused, in French. */
export type ToolResult = { readonly ok: true; readonly data: unknown } | { readonly ok: false; readonly error: string };

/** What a socket tells its opener. */
export interface SocketHandlers {
  message(data: unknown): void;
  close(): void;
}

/** The part of a socket the link uses. */
export interface Socket {
  send(text: string): void;
}

/** Opens a socket to an URL: the browser's WebSocket, or a fake in tests. */
export type Connect = (url: string, handlers: SocketHandlers) => Socket;

/** The game side of the link: the pairing code as it changes, and the tools the QG calls. */
export interface LinkEvents {
  /** The code to give the QG, or `null` while the link is down. */
  paired(code: string | null): void;
  request(tool: string, args: unknown): ToolResult;
}

export interface Link {
  /** Opens the link, once: it then reconnects by itself whenever it drops. */
  start(): void;
}

/** Milliseconds before the first new try, doubled at each failure up to the longest wait. */
const FIRST_RETRY = 1000;
const LONGEST_RETRY = 30000;
/** Characters of a pairing code, as the backend draws them. */
const CODE_LETTERS = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";
const CODE_LENGTH = 6;
const LONGEST_ID = 32;

/** The URL of the link of the backend at `base`: `ws` for `http`, `wss` for `https`. */
export function linkUrl(base: string): string {
  const root = base.endsWith("/") ? base.slice(0, -1) : base;
  return `${root.replace(/^http/, "ws")}/api/link`;
}

function isCode(value: unknown): value is string {
  return (
    typeof value === "string" &&
    value.length === CODE_LENGTH &&
    [...value].every((letter) => CODE_LETTERS.includes(letter))
  );
}

function parse(data: unknown): Readonly<Record<string, unknown>> | null {
  try {
    const message: unknown = JSON.parse(String(data));
    return typeof message === "object" && message !== null ? (message as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

/** The response to a request, in the shape the backend takes. */
function response(id: string, result: ToolResult): string {
  return JSON.stringify({ type: "response", id, ...result });
}

/**
 * The link of the game with the backend at `url`, over which the QG calls its tools. Messages are never trusted:
 * anything but a pairing or a request with an id is ignored, and the tools check their own arguments.
 */
export function createLink(url: string, connect: Connect, delay: Delay, events: LinkEvents): Link {
  let started = false;
  let failures = 0;

  const receive = (socket: Socket, data: unknown): void => {
    const message = parse(data);
    if (message?.type === "paired" && isCode(message.code)) {
      failures = 0;
      events.paired(message.code);
    } else if (message?.type === "request" && typeof message.id === "string" && message.id.length <= LONGEST_ID) {
      socket.send(response(message.id, events.request(String(message.tool), message.args)));
    }
  };

  const open = (): void => {
    const retry = (): void => {
      events.paired(null);
      delay(Math.min(LONGEST_RETRY, FIRST_RETRY * 2 ** failures), open);
      failures += 1;
    };
    try {
      const socket: Socket = connect(url, { message: (data) => receive(socket, data), close: retry });
    } catch {
      retry();
    }
  };

  return {
    start() {
      if (!started) {
        started = true;
        open();
      }
    },
  };
}

/** The browser's WebSocket behind `Connect`. */
export const browserSocket: Connect = (url, handlers) => {
  const socket = new WebSocket(url);
  socket.onmessage = (event) => handlers.message(event.data);
  socket.onclose = () => handlers.close();
  return { send: (text) => socket.send(text) };
};
