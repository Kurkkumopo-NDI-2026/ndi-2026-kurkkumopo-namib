import { describe, expect, it } from "vitest";
import { DAY_END, DAY_START, RAID_DAYS, startMission } from "./state";
import { tick } from "./tick";

const DAY = DAY_END - DAY_START;

describe("tick", () => {
  it("moves the clock forward", () => {
    expect(tick(startMission(1), 30)).toMatchObject({ day: 1, minute: DAY_START + 30, over: false });
  });

  it("adds up small steps like one big step", () => {
    let state = startMission(1);
    for (let step = 0; step < 60; step += 1) {
      state = tick(state, 0.5);
    }
    expect(state.minute).toBeCloseTo(tick(startMission(1), 30).minute);
  });

  it("skips the night to the next dawn", () => {
    expect(tick(startMission(1), DAY)).toMatchObject({ day: 2, minute: DAY_START, over: false });
    expect(tick(startMission(1), DAY + 45)).toMatchObject({ day: 2, minute: DAY_START });
  });

  it("ends the mission at dusk of the last day", () => {
    let state = startMission(1);
    for (let day = 1; day < RAID_DAYS; day += 1) {
      state = tick(state, DAY);
    }
    expect(state).toMatchObject({ day: RAID_DAYS, over: false });
    expect(tick(state, DAY)).toMatchObject({ day: RAID_DAYS, minute: DAY_END, over: true });
  });

  it("stops the clock once the mission is over", () => {
    const over = { ...startMission(1), day: RAID_DAYS, minute: DAY_END, over: true };
    expect(tick(over, 60)).toBe(over);
  });

  it("ignores a step that does not move time forward", () => {
    const state = startMission(1);
    expect(tick(state, 0)).toBe(state);
    expect(tick(state, -5)).toBe(state);
  });

  it("leaves the seed alone", () => {
    expect(tick(startMission(2019), DAY).seed).toBe(2019);
  });
});
