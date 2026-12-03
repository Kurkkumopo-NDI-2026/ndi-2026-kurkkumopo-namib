import { describe, expect, it } from "vitest";
import { startMission } from "./state";
import { weatherAt, weatherOf } from "./weather";

describe("weatherAt", () => {
  it("matches the conditions of the mission brief at the hottest hour", () => {
    expect(weatherAt(14 * 60)).toEqual({ air: 47, ground: 70, wind: 28, humidity: 8 });
  });

  it("is cool, still and less dry before dawn", () => {
    const night = weatherAt(2 * 60);
    expect(night).toEqual({ air: 17, ground: 14, wind: 6, humidity: 34 });
  });

  it("warms up through the morning", () => {
    expect(weatherAt(9 * 60).air).toBeGreaterThan(weatherAt(6 * 60).air);
    expect(weatherAt(12 * 60).air).toBeGreaterThan(weatherAt(9 * 60).air);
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
});
