import { describe, expect, it } from "vitest";
import { CUE_IDS, LAYER_IDS, LAYERS, lengthOf, RECIPES } from "./recipes";

/** Highest pitch a short sound may play: above it a beep turns shrill. */
const SHRILL = 4000;

describe("recipes", () => {
  it("gives every cue at least one voice", () => {
    for (const id of CUE_IDS) {
      expect(RECIPES[id].voices.length, id).toBeGreaterThan(0);
    }
  });

  it("keeps every cue short, below the shrill and within a sane level", () => {
    for (const id of CUE_IDS) {
      const { voices } = RECIPES[id];
      expect(lengthOf(RECIPES[id]), id).toBeLessThanOrEqual(2.5);
      for (const voice of voices) {
        expect(Math.max(voice.from, voice.to), id).toBeLessThanOrEqual(SHRILL);
        expect(voice.gain, id).toBeGreaterThan(0);
        expect(voice.gain, id).toBeLessThanOrEqual(0.5);
        expect(voice.at, id).toBeGreaterThanOrEqual(0);
      }
    }
  });

  it("keeps alarms under a second", () => {
    for (const id of ["alarmSandstorm", "alarmSnake", "alarmKit"] as const) {
      expect(lengthOf(RECIPES[id])).toBeLessThan(1);
    }
  });

  it("lets only the tones of the pause menu through its hush", () => {
    const unducked = CUE_IDS.filter((id) => RECIPES[id].unducked);
    expect(unducked).toEqual(["pause", "resume"]);
  });

  it("measures a sound from its start to the end of its last voice", () => {
    expect(lengthOf({ voices: [], unducked: false })).toBe(0);
    expect(lengthOf(RECIPES.mapBlip)).toBeCloseTo(0.075);
    expect(lengthOf(RECIPES.dawn)).toBeGreaterThan(1.2);
  });

  it("gives each layer sources and a level", () => {
    for (const id of LAYER_IDS) {
      expect(LAYERS[id].sources.length, id).toBeGreaterThan(0);
      expect(LAYERS[id].gain, id).toBeGreaterThan(0);
      expect(LAYERS[id].gain, id).toBeLessThan(0.5);
    }
  });
});
