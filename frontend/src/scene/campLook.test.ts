import { describe, expect, it } from "vitest";
import { type Crisis, type MissionState, startMission } from "../game/state";
import { approach, lookOf, rotorSpeed, snakeAbout } from "./campLook";

const mission = { ...startMission(1), minute: 14 * 60 };

function withCamp(camp: Partial<MissionState["camp"]>): MissionState {
  return { ...mission, camp: { ...mission.camp, ...camp } };
}

describe("approach", () => {
  it("moves towards the target by at most a step, from either side", () => {
    expect(approach(0, 1, 0.25)).toBe(0.25);
    expect(approach(1, 0, 0.25)).toBe(0.75);
    expect(approach(0.9, 1, 0.25)).toBe(1);
  });
});

describe("rotorSpeed", () => {
  it("turns the rotors with the wind", () => {
    expect(rotorSpeed(mission)).toBeCloseTo(28 * 0.12);
    expect(rotorSpeed({ ...mission, storm: { day: 1, until: 900 } })).toBeCloseTo(90 * 0.12);
  });

  it("stops them once braked or broken", () => {
    expect(rotorSpeed(withCamp({ turbinesBraked: true }))).toBe(0);
    expect(rotorSpeed(withCamp({ turbinesBroken: true }))).toBe(0);
  });
});

describe("snakeAbout", () => {
  const crisis: Crisis = { id: 1, kind: "snake", title: "Serpent", options: [], secondsLeft: 20 };

  it("shows the snake while it keeps the robots in, or while its crisis is open", () => {
    expect(snakeAbout(mission)).toBe(false);
    expect(snakeAbout({ ...mission, snake: { day: 1, until: 900, recalled: [] } })).toBe(true);
    expect(snakeAbout({ ...mission, crises: [crisis] })).toBe(true);
    expect(snakeAbout({ ...mission, crises: [{ ...crisis, kind: "kit" }] })).toBe(false);
  });
});

describe("lookOf", () => {
  it("is hard and white at noon, low and warm at dawn", () => {
    const noon = lookOf(12 * 60 + 45, 0);
    const dawn = lookOf(6 * 60 + 20, 0);
    expect(noon.sun).toBeCloseTo(3);
    expect(noon.whiteness).toBe(1);
    expect(dawn.sun).toBeLessThan(2);
    expect(dawn.whiteness).toBeLessThan(0.2);
    expect(dawn.sunPosition[1]).toBeLessThan(noon.sunPosition[1]);
  });

  it("moves the sun from east to west over the day", () => {
    expect(lookOf(5 * 60, 0).sunPosition[0]).toBe(90);
    expect(lookOf(20 * 60, 0).sunPosition[0]).toBe(-90);
  });

  it("dims the light and closes the fog in with the sand of a storm", () => {
    const clear = lookOf(12 * 60, 0);
    const storm = lookOf(12 * 60, 1);
    expect(storm.sun).toBeLessThan(clear.sun / 2);
    expect(storm.haze).toBeLessThan(clear.haze);
    expect([clear.fogNear, clear.fogFar]).toEqual([140, 380]);
    expect([storm.fogNear, storm.fogFar]).toEqual([12, 80]);
    expect(lookOf(12 * 60, 0.5).fogFar).toBe(230);
  });
});
