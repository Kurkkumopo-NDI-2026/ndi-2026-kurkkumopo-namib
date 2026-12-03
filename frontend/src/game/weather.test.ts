import { describe, expect, it } from "vitest";
import { startMission } from "./state";
import { STORM_WIND, SUNRISE, SUNSET, weatherAt, weatherOf } from "./weather";

describe("weatherAt", () => {
  it("matches the conditions of the mission brief at the hottest hour", () => {
    expect(weatherAt(14 * 60)).toEqual({ air: 47, ground: 70, wind: 28, humidity: 8, sunlight: 0.96 });
  });

  it("is cool, still and less dry before dawn", () => {
    const night = weatherAt(2 * 60);
    expect(night).toEqual({ air: 17, ground: 14, wind: 6, humidity: 34, sunlight: 0 });
  });

  it("warms up through the morning", () => {
    expect(weatherAt(9 * 60).air).toBeGreaterThan(weatherAt(6 * 60).air);
    expect(weatherAt(12 * 60).air).toBeGreaterThan(weatherAt(9 * 60).air);
  });

  it("lights the panels from sunrise to sunset, fully halfway between them", () => {
    expect(weatherAt(SUNRISE).sunlight).toBe(0);
    expect(weatherAt(SUNRISE + 60).sunlight).toBeGreaterThan(0);
    expect(weatherAt((SUNRISE + SUNSET) / 2).sunlight).toBe(1);
    expect(weatherAt(SUNSET).sunlight).toBe(0);
    expect(weatherAt(22 * 60).sunlight).toBe(0);
  });

  it("repeats every day", () => {
    expect(weatherAt(26 * 60)).toEqual(weatherAt(2 * 60));
  });
});

describe("weatherOf", () => {
  it("reads the weather at the time of the mission", () => {
    expect(weatherOf(startMission(1))).toEqual(weatherAt(5 * 60));
    expect(weatherOf({ minute: 14 * 60 })).toEqual(weatherAt(14 * 60));
  });

  it("blows hard and hides the sun during a sandstorm", () => {
    const calm = { ...startMission(1), minute: 13 * 60 };
    const stormy = weatherOf({ ...calm, storm: { day: 1, until: 15 * 60 } });
    expect(stormy).toEqual({ ...weatherOf(calm), wind: STORM_WIND, sunlight: 0.1 });
  });
});
