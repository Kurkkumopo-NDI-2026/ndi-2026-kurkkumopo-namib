import { describe, expect, it } from "vitest";
import { weatherAt } from "./weather";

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
