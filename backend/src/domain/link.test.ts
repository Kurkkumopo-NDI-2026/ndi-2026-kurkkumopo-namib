import { describe, expect, it } from "vitest";
import { GameLink, LINK_CLOSED, LinkRegistry, NO_REPLY, REPLY_TIMEOUT_MS, type ToGame } from "./link.js";
import type { RandomBytes, Schedule } from "./ports.js";

/** A schedule run by hand: `fire` runs what is due by then. */
function manualSchedule() {
  const timers: { at: number; run: () => void; cancelled: boolean }[] = [];
  const schedule: Schedule = (ms, run) => {
    const timer = { at: ms, run, cancelled: false };
    timers.push(timer);
    return () => {
      timer.cancelled = true;
    };
  };
  const fire = (now: number) => {
    for (const timer of timers.filter((t) => t.at <= now && !t.cancelled)) {
      timer.cancelled = true;
      timer.run();
    }
  };
  const live = () => timers.filter((t) => !t.cancelled).length;
  return { schedule, fire, live };
}

function openLink() {
  const sent: ToGame[] = [];
  const timers = manualSchedule();
  const link = new GameLink("ABCDEF", (message) => sent.push(message), timers.schedule);
  return { link, sent, timers };
}

describe("GameLink", () => {
  it("sends a request and resolves it with the answer of the tab", async () => {
    const { link, sent, timers } = openLink();
    const outcome = link.request("etat_robots", {});

    expect(sent).toEqual([{ type: "request", id: "1", tool: "etat_robots", args: {} }]);
    expect(link.receive(JSON.stringify({ type: "response", id: "1", ok: true, data: { robots: [] } }))).toBe(true);
    await expect(outcome).resolves.toEqual({ ok: true, data: { robots: [] } });
    expect(timers.live()).toBe(0);
  });

  it("passes on a refusal of the tab", async () => {
    const { link } = openLink();
    const outcome = link.request("envoyer_ordre", { ordre: "demarrer_groupe" });

    link.receive(JSON.stringify({ type: "response", id: "1", ok: false, error: "Hors fenêtre satellite" }));

    await expect(outcome).resolves.toEqual({ ok: false, error: "Hors fenêtre satellite" });
  });

  it("gives up after five seconds without an answer, and drops a late one", async () => {
    const { link, timers } = openLink();
    const outcome = link.request("lire_vigilance", {});

    timers.fire(REPLY_TIMEOUT_MS - 1);
    timers.fire(REPLY_TIMEOUT_MS);

    await expect(outcome).resolves.toEqual({ ok: false, error: NO_REPLY });
    expect(link.receive(JSON.stringify({ type: "response", id: "1", ok: true, data: null }))).toBe(true);
  });

  it("numbers the requests and settles each one on its own", async () => {
    const { link, sent } = openLink();
    const first = link.request("etat_robots", {});
    const second = link.request("lister_alertes", {});

    link.receive(JSON.stringify({ type: "response", id: "2", ok: true, data: 2 }));
    link.receive(JSON.stringify({ type: "response", id: "1", ok: true, data: 1 }));

    expect(sent.map((message) => message.type === "request" && message.id)).toEqual(["1", "2"]);
    await expect(first).resolves.toEqual({ ok: true, data: 1 });
    await expect(second).resolves.toEqual({ ok: true, data: 2 });
  });

  it.each([
    ["not JSON", "{"],
    ["another type", JSON.stringify({ type: "hello", id: "1", ok: true, data: 1 })],
    ["a success without data", JSON.stringify({ type: "response", id: "1", ok: true })],
    ["a failure without error", JSON.stringify({ type: "response", id: "1", ok: false })],
  ])("ignores %s", (_, raw) => {
    const { link } = openLink();
    expect(link.receive(raw)).toBe(false);
  });

  it("answers every waiting request once closed, and any later one at once", async () => {
    const { link, sent, timers } = openLink();
    const waiting = link.request("etat_robots", {});

    link.close();

    await expect(waiting).resolves.toEqual({ ok: false, error: LINK_CLOSED });
    await expect(link.request("etat_robots", {})).resolves.toEqual({ ok: false, error: LINK_CLOSED });
    expect(sent).toHaveLength(1);
    expect(timers.live()).toBe(0);
  });
});

describe("LinkRegistry", () => {
  /** Each draw filled with the next value: 0 makes the code AAAAAA, 1 makes BBBBBB. */
  function draws(...fills: number[]): RandomBytes {
    return (size) => new Uint8Array(size).fill(fills.shift()!);
  }

  it("pairs each tab under its own code and tells it", () => {
    const registry = new LinkRegistry(draws(0, 0, 1), manualSchedule().schedule);
    const sent: ToGame[] = [];

    const first = registry.open(() => {});
    const second = registry.open((message) => sent.push(message));

    expect(first.code).toBe("AAAAAA");
    expect(second.code).toBe("BBBBBB");
    expect(sent).toEqual([{ type: "paired", code: "BBBBBB" }]);
    expect(registry.find(" bbbbbb")).toBe(second);
  });

  it("forgets a closed tab and closes its link", async () => {
    const registry = new LinkRegistry(draws(0), manualSchedule().schedule);
    const link = registry.open(() => {});
    const waiting = link.request("etat_robots", {});

    registry.close(link);

    expect(registry.find("AAAAAA")).toBeUndefined();
    await expect(waiting).resolves.toEqual({ ok: false, error: LINK_CLOSED });
  });

  it("does nothing for a socket closed before it was paired", () => {
    expect(() => new LinkRegistry(draws(0), manualSchedule().schedule).close(undefined)).not.toThrow();
  });
});
