import { describe, expect, it, vi } from "vitest";
import { applyCommand } from "../game/commands";
import { type MissionState, startMission } from "../game/state";
import { createSound, MUTE_CODE, type PageState } from "./engine";
import { fakeContext } from "./fakeContext";
import type { Store } from "./settings";

const MORNING = startMission(2019);
const PLAYING: PageState = { paused: false, proposal: false, alert: null, evening: "day", recapTyped: 0 };

function memoryStore(): Store & { entries: Map<string, string> } {
  const entries = new Map<string, string>();
  return { entries, read: (key) => entries.get(key) ?? null, write: (key, value) => Boolean(entries.set(key, value)) };
}

/** A sound on a fake context, with the count of the oscillators and noises started for short sounds. */
function setup(state: AudioContextState = "running") {
  const fake = fakeContext(state);
  const open = vi.fn(() => fake.context);
  const store = memoryStore();
  const sound = createSound(open, store);
  const started = () =>
    fake.nodes.filter(({ kind, started }) => kind !== "destination" && started !== null && started > 0);
  const hear = (seconds: number, mission: MissionState = MORNING, focused: string | null = null, page = PLAYING) =>
    sound.hear(seconds, mission, { focused: focused as never }, page);
  return { ...fake, open, store, sound, started, hear };
}

describe("createSound", () => {
  it("stays silent and harmless where there is no audio", () => {
    const open = vi.fn(() => null);
    const sound = createSound(open, memoryStore());
    sound.wake();
    sound.wake();
    expect(open).toHaveBeenCalledTimes(1);
    sound.hear(0, MORNING, { focused: null }, PLAYING);
    sound.hear(1, { ...MORNING, outcome: "lost" }, { focused: "Screen_Alerts" }, PLAYING);
    sound.key("Screen_Minitel", "a", "KeyQ");
    sound.order({ type: "generator", on: true }, MORNING, MORNING);
  });

  it("opens the audio on the first gesture only, and resumes it while the browser holds it", () => {
    const { open, sound, resumes, context } = setup("suspended");
    expect(open).not.toHaveBeenCalled();
    sound.wake();
    sound.wake();
    expect(open).toHaveBeenCalledTimes(1);
    expect(resumes).toHaveLength(2);
    context.state = "running";
    sound.wake();
    expect(resumes).toHaveLength(2);
  });

  it("survives a refused resume", async () => {
    const { sound, context } = setup("suspended");
    context.resume = () => Promise.reject(new Error("no gesture"));
    expect(() => sound.wake()).not.toThrow();
    await expect(Promise.resolve()).resolves.toBeUndefined();
  });

  it("mixes the soundscape at the volume of the settings, and plays the cues of what changed", () => {
    const { sound, nodes, started, hear } = setup();
    sound.wake();
    hear(1);
    const output = nodes.find(({ kind }) => kind === "compressor")!;
    expect(output).toBeDefined();
    const fades = nodes.flatMap(({ params }) => Object.values(params).flatMap(({ calls }) => calls));
    expect(fades).toContain("gain fade 0.36 at 0");
    expect(started()).toHaveLength(0);
    hear(2, MORNING, "Screen_Alerts");
    expect(started().length).toBeGreaterThan(0);
  });

  it("hears nothing of the frames before the first gesture", () => {
    const { sound, started, hear } = setup();
    hear(200);
    hear(300);
    hear(301, MORNING, "Screen_Alerts");
    sound.wake();
    hear(302, MORNING, "Screen_Alerts");
    expect(started()).toHaveLength(0);
  });

  it("beats the heart at its pace while the body is hot", () => {
    const { sound, started, hear } = setup();
    sound.wake();
    const hot = { ...MORNING, explorer: { ...MORNING.explorer, temperature: 40 } };
    hear(200, hot);
    expect(started()).toHaveLength(2);
    hear(300, hot);
    const beaten = started().length;
    hear(300.2, hot);
    expect(started()).toHaveLength(beaten);
    hear(301, hot);
    expect(started()).toHaveLength(beaten + 2);
  });

  it("repeats the alarm of a crisis waiting at its pace, then reminds of it once looked at, never while paused", () => {
    const { sound, started, hear } = setup();
    sound.wake();
    const waiting = { crisis: 1, kind: "kit" as const, acknowledged: false, secondsLeft: 25 };
    const frames: [number, typeof waiting | null, boolean, number][] = [
      // The alarm of the opening sounds by itself: the repeats come a pace later, three beeps each.
      [10, waiting, false, 0],
      [12.4, waiting, false, 0],
      [12.5, waiting, false, 3],
      [13.7, { ...waiting, secondsLeft: 9 }, false, 0],
      [15, { ...waiting, secondsLeft: 8 }, false, 3],
      [16.25, { ...waiting, secondsLeft: 7 }, false, 3],
      [17, { ...waiting, acknowledged: true }, false, 0],
      [24.9, { ...waiting, acknowledged: true }, false, 0],
      [25, { ...waiting, acknowledged: true }, false, 1],
      [30, null, false, 0],
      [31, waiting, true, 1],
      [40, waiting, true, 0],
    ];
    for (const [seconds, alert, paused, more] of frames) {
      const before = started().length;
      hear(seconds, MORNING, null, { ...PLAYING, alert, paused });
      expect(started().length - before, `at ${seconds}`).toBe(more);
    }
  });

  it("follows MIRA on the Minitel as she types, and the messages sent to her", () => {
    const { sound, started, hear } = setup();
    sound.wake();
    hear(100);
    const quiet = started().length;
    sound.say(["BONJOUR"]);
    hear(100.1);
    expect(started().length).toBeGreaterThan(quiet);
    hear(200);
    const typed = started().length;
    sound.sent("ETAT", false);
    hear(200.1);
    expect(started().length).toBeGreaterThan(typed);
    hear(300);
    const answered = started().length;
    sound.sent("QUI ES-TU", true);
    hear(300.1);
    expect(started()).toHaveLength(answered);
  });

  it("hears the Minitel wiped by an alert: nothing typed while it blinks, then MIRA typing about it", () => {
    const { sound, started, hear } = setup();
    sound.wake();
    hear(100);
    sound.say(["BONJOUR, JE SUIS MIRA, JE PARLE LONGTEMPS."]);
    sound.alert(["!! TEMPETE DE SABLE"]);
    const quiet = started().length;
    hear(100.5);
    hear(102.5);
    expect(started()).toHaveLength(quiet);
    hear(103.2);
    expect(started().length).toBeGreaterThan(quiet);
  });

  it("holds the vigilance check while a question waits, as the tube does", () => {
    const { sound, started, hear } = setup();
    const asking = { ...PLAYING, proposal: true };
    sound.wake();
    hear(30, MORNING, null, asking);
    hear(31, MORNING, null, asking);
    const held = started().length;
    hear(50, MORNING, null, asking);
    hear(60, MORNING, null, asking);
    expect(started()).toHaveLength(held);
    hear(61);
    hear(62);
    expect(started().length).toBeGreaterThan(held);
  });

  it("clicks the keys the screens take and sounds the orders, then hears a proposal accepted", () => {
    const { sound, started, hear } = setup();
    sound.wake();
    hear(1);
    sound.key("Screen_Minitel", "a", "KeyQ");
    const clicked = started().length;
    expect(clicked).toBeGreaterThan(0);
    sound.key("Screen_Alerts", "a", "KeyQ");
    expect(started()).toHaveLength(clicked);
    hear(2, MORNING, null, { ...PLAYING, proposal: true });
    const command = { type: "generator", on: true } as const;
    const after = applyCommand(MORNING, command);
    sound.order(command, MORNING, after);
    const ordered = started().length;
    expect(ordered).toBeGreaterThan(clicked);
    hear(3, after);
    expect(started().length).toBeGreaterThan(ordered);
  });

  it("turns the volume and mutes, and keeps the settings", () => {
    const { sound, store } = setup();
    expect(sound.settings()).toEqual({ volume: 0.6, muted: false });
    sound.adjust("louder");
    sound.adjust("mute");
    expect(sound.settings()).toEqual({ volume: 0.7, muted: true });
    expect(store.entries.get("mirage.muted")).toBe("true");
    expect(createSound(() => null, store).settings()).toEqual({ volume: 0.7, muted: true });
    expect(MUTE_CODE).toBe("KeyM");
  });
});
