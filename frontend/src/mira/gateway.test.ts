import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { createGateway, type Delay, type Fetcher, GATEWAY_TIMEOUT, readReply } from "./gateway";
import { missionSnapshot } from "./snapshot";

const SNAPSHOT = missionSnapshot(startMission(2019));

interface Call {
  readonly url: string;
  readonly headers?: Readonly<Record<string, string>>;
  readonly body?: string;
  readonly signal: AbortSignal;
}

/** A backend answering each call with the next of its replies, as a status and a body, or by failing. */
function fakeBackend(...replies: ([number, unknown] | "fail" | "hang")[]) {
  const calls: Call[] = [];
  const fetcher: Fetcher = async (url, init) => {
    calls.push({ url, ...init });
    const reply = replies.shift();
    if (reply === "fail") {
      throw new TypeError("Failed to fetch");
    }
    if (reply === "hang" || reply === undefined) {
      return new Promise((_, reject) => init.signal.addEventListener("abort", () => reject(new Error("aborted"))));
    }
    return { status: reply[0], json: async () => reply[1] };
  };
  return { calls, fetcher };
}

/** Timers run only when asked to. */
function fakeDelay() {
  const timers: [number, () => void][] = [];
  const delay: Delay = (milliseconds, run) => timers.push([milliseconds, run]);
  return { timers, delay, fire: () => timers.forEach(([, run]) => run()) };
}

const SESSION: [number, unknown] = [200, { token: "t1" }];

describe("readReply", () => {
  it("takes an answer or an order, and nothing else", () => {
    expect(readReply({ kind: "answer", text: "Bois." })).toEqual({ kind: "answer", text: "Bois." });
    const tool = { kind: "tool", tool: "envoyer_ordre", args: { ordre: "replier_panneaux" } };
    expect(readReply(tool)).toEqual(tool);
    for (const body of [null, "x", { kind: "answer", text: " " }, { kind: "answer" }, { kind: "tool", tool: "x" }, {}]) {
      expect(readReply(body)).toEqual({ kind: "fallback" });
    }
  });
});

describe("createGateway", () => {
  it("opens a session once, then asks with it the question cut to the limit and the snapshot", async () => {
    const { calls, fetcher } = fakeBackend(SESSION, [200, { kind: "answer", text: "Oui." }], [200, { kind: "answer", text: "Non." }]);
    const gateway = createGateway("http://backend:8080/", fetcher, fakeDelay().delay);
    expect(await gateway.ask({ question: ` ${"x".repeat(130)} `, snapshot: SNAPSHOT })).toEqual({ kind: "answer", text: "Oui." });
    expect(await gateway.ask({ question: "Et après ?", snapshot: SNAPSHOT })).toEqual({ kind: "answer", text: "Non." });
    expect(calls.map(({ url }) => url)).toEqual([
      "http://backend:8080/api/session",
      "http://backend:8080/api/mira",
      "http://backend:8080/api/mira",
    ]);
    expect(calls[1].headers).toEqual({ authorization: "Bearer t1", "content-type": "application/json" });
    expect(JSON.parse(calls[1].body ?? "")).toEqual({ question: "x".repeat(120), snapshot: SNAPSHOT, history: [] });
  });

  it("sends the last exchanges and a projection, each cut to the limits of the backend", async () => {
    const { calls, fetcher } = fakeBackend(SESSION, [200, { kind: "answer", text: "Oui." }]);
    const gateway = createGateway("http://b", fetcher, fakeDelay().delay);
    const history = [1, 2, 3, 4].map((rank) => ({ question: `Q${rank}`, answer: `${rank}`.repeat(300) }));
    await gateway.ask({ question: "Et maintenant ?", snapshot: SNAPSHOT, history, projection: "P".repeat(700) });
    const body = JSON.parse(calls[1].body ?? "");
    expect(body.history).toEqual([2, 3, 4].map((rank) => ({ question: `Q${rank}`, answer: `${rank}`.repeat(280) })));
    expect(body.projection).toBe("P".repeat(600));
  });

  it("opens a new session once when the backend forgot the one kept", async () => {
    const { calls, fetcher } = fakeBackend(
      SESSION,
      [401, { kind: "fallback", reason: "session" }],
      [200, { token: "t2" }],
      [200, { kind: "tool", tool: "basculer_veille", args: { appareil: "lab", veille: true } }],
    );
    const reply = await createGateway("http://backend", fetcher, fakeDelay().delay).ask({ question: "Économise", snapshot: SNAPSHOT });
    expect(reply).toEqual({ kind: "tool", tool: "basculer_veille", args: { appareil: "lab", veille: true } });
    expect(calls[3].headers?.authorization).toBe("Bearer t2");
  });

  it("falls back on a session refused, twice forgotten, or a reply not understood", async () => {
    const quota = fakeBackend([429, { kind: "fallback", reason: "quota" }]);
    expect(await createGateway("http://b", quota.fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({
      kind: "fallback",
    });
    const odd = fakeBackend([200, { token: 7 }]);
    expect(await createGateway("http://b", odd.fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({
      kind: "fallback",
    });
    const forgotten = fakeBackend(SESSION, [401, {}], SESSION, [401, {}]);
    expect(await createGateway("http://b", forgotten.fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({
      kind: "fallback",
    });
    const busy = fakeBackend(SESSION, [429, { kind: "fallback", reason: "quota" }]);
    expect(await createGateway("http://b", busy.fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({
      kind: "fallback",
    });
    const disabled = fakeBackend(SESSION, [200, { kind: "fallback", reason: "disabled" }]);
    expect(await createGateway("http://b", disabled.fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({
      kind: "fallback",
    });
  });

  it("falls back on a network error", async () => {
    const { fetcher } = fakeBackend("fail");
    expect(await createGateway("http://b", fetcher, fakeDelay().delay).ask({ question: "?", snapshot: SNAPSHOT })).toEqual({ kind: "fallback" });
  });

  it("gives up and aborts the call once its time is up", async () => {
    const { calls, fetcher } = fakeBackend(SESSION, "hang");
    const timer = fakeDelay();
    const asked = createGateway("http://b", fetcher, timer.delay).ask({ question: "?", snapshot: SNAPSHOT });
    await Promise.resolve();
    expect(timer.timers.map(([milliseconds]) => milliseconds)).toEqual([GATEWAY_TIMEOUT]);
    timer.fire();
    expect(await asked).toEqual({ kind: "fallback" });
    expect(calls[0].signal.aborted).toBe(true);
  });
});
