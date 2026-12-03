import { describe, expect, it } from "vitest";
import { DAY_END, DAY_START, MISSION_MINUTES_PER_SECOND, startMission } from "./state";

describe("startMission", () => {
  it("starts on the first day before dawn", () => {
    expect(startMission(2019)).toEqual({ seed: 2019, day: 1, minute: 5 * 60, over: false });
  });

  it("keeps the seed it was given", () => {
    expect(startMission(7).seed).toBe(7);
  });
});

describe("mission clock", () => {
  it("plays a day of watch in four and a half minutes", () => {
    expect((DAY_END - DAY_START) / MISSION_MINUTES_PER_SECOND).toBeCloseTo(270);
  });
});
