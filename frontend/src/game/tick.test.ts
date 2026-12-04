import { describe, expect, it } from "vitest";
import { DAY_END, DAY_START, type MissionState, RAID_DAYS, startMission } from "./state";
import { atDusk, nextDay, playThrough, tick } from "./tick";

const DAY = DAY_END - DAY_START;

describe("tick", () => {
  it("moves the clock forward", () => {
    expect(tick(startMission(1), 30)).toMatchObject({ day: 1, minute: DAY_START + 30, outcome: "running" });
  });

  it("adds up small steps like one big step", () => {
    let state = startMission(1);
    for (let step = 0; step < 60; step += 1) {
      state = tick(state, 0.5);
    }
    expect(state.minute).toBeCloseTo(tick(startMission(1), 30).minute);
  });

  it("stops at dusk, where the day waits for its night", () => {
    const dusk = tick(startMission(1), DAY + 45);
    expect(dusk).toMatchObject({ day: 1, minute: DAY_END, outcome: "running" });
    expect(atDusk(dusk)).toBe(true);
    expect(atDusk(startMission(1))).toBe(false);
    expect(tick(dusk, 60)).toBe(dusk);
  });

  it("runs the last minutes of the day up to dusk like any other", () => {
    const evening = { ...tick(startMission(1), DAY - 30), crises: [] };
    expect(tick(evening, 45).resources.water).toBeLessThan(evening.resources.water);
  });

  it("goes through the night to the next dawn, only from dusk", () => {
    const dusk = tick(startMission(1), DAY);
    expect(nextDay(dusk)).toMatchObject({ day: 2, minute: DAY_START, outcome: "running", plannedDay: 2 });
    const noon = tick(startMission(1), 60);
    expect(nextDay(noon)).toBe(noon);
  });

  it("brings the mule home over the night, its expedition over", () => {
    const start = startMission(1);
    const expedition = { site: "wreck" as const, path: [], length: 900, travelled: 300 };
    const mule = { ...start.machines.mule, deployed: true };
    const dusk: MissionState = {
      ...start,
      minute: DAY_END,
      machines: { ...start.machines, mule },
      exploration: { ...start.exploration, expedition },
    };
    const dawn = nextDay(dusk);
    expect(dawn.exploration.expedition).toBeNull();
    expect(dawn.machines.mule.deployed).toBe(false);
  });

  it("plays through the night at once for simulated raids", () => {
    expect(playThrough(startMission(1), DAY)).toEqual(nextDay(tick(startMission(1), DAY)));
    expect(playThrough(startMission(1), DAY + 45)).toMatchObject({ day: 2, minute: DAY_START });
    expect(playThrough(startMission(1), 30)).toEqual(tick(startMission(1), 30));
  });

  it("ends the mission at dusk of the last day", () => {
    const end = tick({ ...startMission(1), day: RAID_DAYS }, DAY);
    expect(end).toMatchObject({ day: RAID_DAYS, minute: DAY_END, outcome: "won" });
    expect(atDusk(end)).toBe(false);
    expect(nextDay(end)).toBe(end);
  });

  it("stops the clock once the mission is over", () => {
    const won: MissionState = { ...startMission(1), day: RAID_DAYS, minute: DAY_END, outcome: "won" };
    expect(tick(won, 60)).toBe(won);
    const lost: MissionState = { ...startMission(1), outcome: "lost" };
    expect(tick(lost, 60)).toBe(lost);
  });

  it("stands still while a crisis waits for a decision", () => {
    const crisis = { id: 1, kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const waiting: MissionState = { ...startMission(1), crises: [crisis] };
    expect(tick(waiting, 60)).toBe(waiting);
  });

  it("ignores a step that does not move time forward", () => {
    const state = startMission(1);
    expect(tick(state, 0)).toBe(state);
    expect(tick(state, -5)).toBe(state);
  });

  it("runs the machines as time goes by and over the night", () => {
    const flown = tick(startMission(1), 60).machines;
    expect(flown.drone1.battery).toBeLessThan(100);
    expect(flown.scout.battery).toBeLessThan(100);
    expect(playThrough(startMission(1), DAY).machines.scout.battery).toBeLessThan(100);
  });

  it("runs the energy of the camp", () => {
    expect(tick(startMission(1), 60).resources.energy).toBeLessThan(startMission(1).resources.energy);
  });

  it("sheds devices when the night is more than the batteries can carry", () => {
    expect(playThrough(startMission(1), DAY).shed.length).toBeGreaterThan(0);
  });

  it("lets Stéphane drink as time goes by", () => {
    expect(tick(startMission(1), 60).resources.water).toBeLessThan(startMission(1).resources.water);
  });

  it("works on the objectives of the day", () => {
    const flown = { ...startMission(1), survey: { ...startMission(1).survey, shots: [0, 1] } };
    expect(tick(flown, 1).objectives[0].progress).toBeGreaterThan(0);
  });

  it("lets the QG read the photos of the canyon", () => {
    const shot = { ...startMission(1), survey: { ...startMission(1).survey, shots: [0, 1, 2] } };
    expect(tick(shot, 30).survey.analysis).toBeCloseTo(0.5);
  });

  it("replays the same mission from the same seed", () => {
    const twoDays = () => playThrough(playThrough(startMission(2019), DAY), DAY);
    expect(twoDays()).toEqual(twoDays());
  });

  it("announces the storms of the day ahead of time", () => {
    const dawn = nextDay({ ...tick(startMission(2019), 1), minute: DAY_END });
    expect(dawn.forecasts).toEqual([]);
    const morning = tick(dawn, 6 * 60);
    expect(morning.forecasts).toEqual([{ kind: "sandstorm", day: 2, minute: 11 * 60 + 39, probability: 0.6 }]);
  });
});
