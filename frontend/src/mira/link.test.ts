import { afterEach, describe, expect, it, vi } from "vitest";
import type { Delay } from "./gateway";
import { browserSocket, type Connect, createLink, linkUrl, type SocketHandlers, type ToolResult } from "./link";

/** Sockets opened so far, with what was sent on each; opening fails while `refuse` is set. */
function fakeSockets() {
  const opened: { url: string; handlers: SocketHandlers; sent: string[] }[] = [];
  const state = { refuse: false };
  const connect: Connect = (url, handlers) => {
    if (state.refuse) {
      throw new SyntaxError("bad url");
    }
    const sent: string[] = [];
    opened.push({ url, handlers, sent });
    return { send: (text) => sent.push(text) };
  };
  return { opened, connect, state };
}

function fakeDelay() {
  const timers: [number, () => void][] = [];
  const delay: Delay = (milliseconds, run) => timers.push([milliseconds, run]);
  /** Runs the timers due so far. */
  const fire = () => timers.splice(0).forEach(([, run]) => run());
  return { timers, delay, fire };
}

function setUp(answer: (tool: string, args: unknown) => ToolResult = () => ({ ok: true, data: {} })) {
  const sockets = fakeSockets();
  const timer = fakeDelay();
  const codes: (string | null)[] = [];
  const requests: [string, unknown][] = [];
  const link = createLink("ws://b/api/link", sockets.connect, timer.delay, {
    paired: (code) => codes.push(code),
    request: (tool, args) => {
      requests.push([tool, args]);
      return answer(tool, args);
    },
  });
  return { ...sockets, ...timer, codes, requests, link };
}

describe("linkUrl", () => {
  it("speaks WebSocket to the same host, secure when the backend is", () => {
    expect(linkUrl("http://localhost:8080")).toBe("ws://localhost:8080/api/link");
    expect(linkUrl("https://mirage.example/")).toBe("wss://mirage.example/api/link");
  });
});

describe("createLink", () => {
  it("opens once and tells the pairing code", () => {
    const { opened, codes, link } = setUp();
    link.start();
    link.start();
    expect(opened.map(({ url }) => url)).toEqual(["ws://b/api/link"]);
    opened[0].handlers.message(JSON.stringify({ type: "paired", code: "K7QX2M" }));
    expect(codes).toEqual(["K7QX2M"]);
  });

  it("answers each request with its id, ok or not", () => {
    const { opened, requests, link } = setUp((tool) =>
      tool === "etat_robots" ? { ok: true, data: { machines: [] } } : { ok: false, error: "Outil inconnu." },
    );
    link.start();
    const { handlers, sent } = opened[0];
    handlers.message(JSON.stringify({ type: "request", id: "1", tool: "etat_robots", args: {} }));
    handlers.message(JSON.stringify({ type: "request", id: "2", tool: 5, args: { x: 1 } }));
    expect(requests).toEqual([
      ["etat_robots", {}],
      ["5", { x: 1 }],
    ]);
    expect(sent.map((text) => JSON.parse(text))).toEqual([
      { type: "response", id: "1", ok: true, data: { machines: [] } },
      { type: "response", id: "2", ok: false, error: "Outil inconnu." },
    ]);
  });

  it("ignores what it does not understand", () => {
    const { opened, codes, requests, link } = setUp();
    link.start();
    const { handlers, sent } = opened[0];
    for (const message of [
      "not json",
      "null",
      "42",
      JSON.stringify({ type: "paired", code: "short" }),
      JSON.stringify({ type: "paired", code: "K7QX2!" }),
      JSON.stringify({ type: "paired", code: 123456 }),
      JSON.stringify({ type: "request", id: 1, tool: "etat_robots" }),
      JSON.stringify({ type: "request", id: "x".repeat(33), tool: "etat_robots" }),
      JSON.stringify({ type: "hello" }),
    ]) {
      handlers.message(message);
    }
    expect(codes).toEqual([]);
    expect(requests).toEqual([]);
    expect(sent).toEqual([]);
  });

  it("reconnects with a growing delay when it drops, from the start again once paired", () => {
    const { opened, timers, fire, codes, state, link } = setUp();
    link.start();
    opened[0].handlers.message(JSON.stringify({ type: "paired", code: "AAAAAA" }));
    opened[0].handlers.close();
    expect(codes).toEqual(["AAAAAA", null]);
    state.refuse = true;
    const waits: number[] = [];
    for (let attempt = 0; attempt < 7; attempt++) {
      waits.push(timers[0][0]);
      fire();
    }
    expect(waits).toEqual([1000, 2000, 4000, 8000, 16000, 30000, 30000]);
    state.refuse = false;
    fire();
    expect(opened).toHaveLength(2);
    opened[1].handlers.message(JSON.stringify({ type: "paired", code: "BBBBBB" }));
    opened[1].handlers.close();
    expect(timers.map(([milliseconds]) => milliseconds)).toEqual([1000]);
  });
});

describe("browserSocket", () => {
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it("wraps the WebSocket of the browser", () => {
    const sockets: { url: string; sent: string[]; onmessage?: (event: { data: unknown }) => void; onclose?: () => void }[] =
      [];
    vi.stubGlobal(
      "WebSocket",
      class {
        sent: string[] = [];
        constructor(readonly url: string) {
          sockets.push(this);
        }
        send(text: string) {
          this.sent.push(text);
        }
      },
    );
    const heard: unknown[] = [];
    let closed = 0;
    const socket = browserSocket("ws://b/api/link", { message: (data) => heard.push(data), close: () => (closed += 1) });
    socket.send("hi");
    sockets[0].onmessage?.({ data: "x" });
    sockets[0].onclose?.();
    expect(sockets[0].url).toBe("ws://b/api/link");
    expect(sockets[0].sent).toEqual(["hi"]);
    expect(heard).toEqual(["x"]);
    expect(closed).toBe(1);
  });
});
