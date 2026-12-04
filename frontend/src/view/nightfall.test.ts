import { describe, expect, it } from "vitest";
import { DAY_END, startMission } from "../game/state";
import { dayRecap } from "../mira/recap";
import {
  CHARS_PER_SECOND,
  DAYLIGHT,
  dawnBreaks,
  daybreak,
  FADE_SECONDS,
  holdsGame,
  type Nightfall,
  nightfall,
  nightfallView,
  pressNightfall,
  runNightfall,
  TITLE_SECONDS,
} from "./nightfall";

const dawn = startMission(2019);
const dusk = { ...dawn, minute: DAY_END };
const recap = dayRecap(dawn, dusk);
const typingSeconds = recap.join("").length / CHARS_PER_SECOND;
const evening = nightfall(dawn, dusk);
const at = (phase: Nightfall["phase"], seconds = 0): Nightfall => ({ ...evening, phase, seconds });

describe("nightfall", () => {
  it("starts the end of a day fading to black, with MIRA's recap, the prompt and the title of the next day", () => {
    expect(evening).toEqual({
      phase: "fadingOut",
      seconds: 0,
      evening: true,
      recap,
      prompt: "ESPACE OU CLIC : JOUR 2",
      title: ["JOUR 2 / 4 · 05:00", "NETTOYER LES PANNEAUX SOLAIRES"],
    });
  });

  it("opens a day on its title, without holding the game", () => {
    expect(daybreak(dawn)).toMatchObject({ phase: "title", evening: false, recap: [] });
    expect(daybreak(dawn).title).toEqual(["JOUR 1 / 4 · 05:00", "CARTOGRAPHIER LA DUNE 7 AU DRONE"]);
    expect(daybreak({ ...dawn, objectives: [] }).title).toEqual(["JOUR 1 / 4 · 05:00"]);
    expect(holdsGame(daybreak(dawn))).toBe(false);
  });

  it("holds the game from dusk until the picture is back, and only then", () => {
    for (const phase of ["fadingOut", "recap", "waiting", "title", "fadingIn"] as const) {
      expect(holdsGame(at(phase))).toBe(true);
    }
    expect(holdsGame(DAYLIGHT)).toBe(false);
  });
});

describe("runNightfall", () => {
  it("fades to black, then types the recap, then waits for the explorer", () => {
    expect(runNightfall(evening, 1)).toMatchObject({ phase: "fadingOut", seconds: 1 });
    expect(runNightfall(evening, FADE_SECONDS + 1)).toMatchObject({ phase: "recap", seconds: 1 });
    const typed = runNightfall(evening, FADE_SECONDS + typingSeconds);
    expect(typed).toMatchObject({ phase: "waiting", seconds: 0 });
    expect(runNightfall(typed, 600)).toBe(typed);
  });

  it("shows the title of the new day, fades in, and gives the day back", () => {
    expect(runNightfall(at("title"), TITLE_SECONDS + 0.5)).toMatchObject({ phase: "fadingIn", seconds: 0.5 });
    expect(runNightfall(at("title"), TITLE_SECONDS + FADE_SECONDS)).toBe(DAYLIGHT);
    expect(runNightfall(daybreak(dawn), TITLE_SECONDS + FADE_SECONDS + 9)).toBe(DAYLIGHT);
  });

  it("stands still without time, and in daylight", () => {
    expect(runNightfall(evening, 0)).toBe(evening);
    expect(runNightfall(evening, -1)).toBe(evening);
    expect(runNightfall(DAYLIGHT, 5)).toBe(DAYLIGHT);
  });
});

describe("pressNightfall", () => {
  it("shows the whole recap at once on the first key, and goes on to the new day on the next one", () => {
    const shown = pressNightfall(at("recap", 1));
    expect(shown).toMatchObject({ phase: "waiting", seconds: 0 });
    const next = pressNightfall(shown);
    expect(next).toMatchObject({ phase: "title", seconds: 0 });
    expect(dawnBreaks(shown, next)).toBe(true);
    expect(dawnBreaks(at("recap"), shown)).toBe(false);
  });

  it("does nothing while the picture fades, on the title, or in daylight", () => {
    for (const phase of ["fadingOut", "title", "fadingIn"] as const) {
      expect(pressNightfall(at(phase))).toEqual(at(phase));
    }
    expect(pressNightfall(DAYLIGHT)).toBe(DAYLIGHT);
  });
});

describe("nightfallView", () => {
  it("shows nothing in daylight", () => {
    expect(nightfallView(DAYLIGHT)).toEqual({ shown: false, black: 0, lines: [], typed: 0, prompt: "", title: [] });
  });

  it("darkens the picture as it fades out, and lightens it as it fades in", () => {
    expect(nightfallView(at("fadingOut", FADE_SECONDS / 2))).toMatchObject({ shown: true, black: 0.5, lines: [] });
    expect(nightfallView(at("fadingIn", FADE_SECONDS / 4)).black).toBe(0.75);
    expect(nightfallView(at("recap")).black).toBe(1);
  });

  it("types the recap line by line, the last one as far as it got", () => {
    const first = recap[0].length;
    expect(nightfallView(at("recap", 0)).lines).toEqual([]);
    expect(nightfallView(at("recap", 5 / CHARS_PER_SECOND)).lines).toEqual([recap[0].slice(0, 5)]);
    expect(nightfallView(at("recap", 5 / CHARS_PER_SECOND)).typed).toBe(5);
    const second = nightfallView(at("recap", (first + 3) / CHARS_PER_SECOND)).lines;
    expect(second).toEqual([recap[0], recap[1].slice(0, 3)]);
    expect(nightfallView(at("recap", (first + 3) / CHARS_PER_SECOND)).prompt).toBe("");
  });

  it("shows the whole recap and the prompt while it waits, then the title alone", () => {
    expect(nightfallView(at("waiting"))).toMatchObject({ lines: recap, prompt: "ESPACE OU CLIC : JOUR 2", title: [] });
    expect(nightfallView(at("title"))).toMatchObject({ lines: [], prompt: "", title: evening.title });
    expect(nightfallView(at("fadingIn")).title).toEqual(evening.title);
  });
});
