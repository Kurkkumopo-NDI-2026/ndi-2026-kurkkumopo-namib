import { describe, expect, it } from "vitest";
import {
  DAY_END,
  DAY_START,
  DEVICE_IDS,
  ENERGY_CAPACITY,
  MACHINE_IDS,
  MISSION_MINUTES_PER_SECOND,
  RAID_DAYS,
  startMission,
} from "./state";

describe("startMission", () => {
  it("starts on the first day before dawn", () => {
    expect(startMission(2019)).toMatchObject({
      seed: 2019,
      day: 1,
      minute: 5 * 60,
      outcome: "running",
      lossReason: null,
    });
  });

  it("starts with every device running and every machine charged and sound", () => {
    const { devices, machines } = startMission(1);
    for (const id of DEVICE_IDS) {
      expect(devices[id]).toMatchObject({ standby: false });
      expect(devices[id].watts).toBeGreaterThan(0);
    }
    for (const id of MACHINE_IDS) {
      expect(machines[id]).toMatchObject({ battery: 100, status: "ok", overheat: 0 });
    }
  });

  it("starts with stores in hand, a fit explorer and the camp producing", () => {
    const { resources, explorer, camp } = startMission(1);
    expect(resources.energy).toBeGreaterThan(0);
    expect(resources.energy).toBeLessThanOrEqual(ENERGY_CAPACITY);
    expect(resources.water).toBeGreaterThan(0);
    expect(explorer).toEqual({ hydration: 100, temperature: 37 });
    expect(camp).toEqual({ panelsFolded: false, turbinesBraked: false, turbinesBroken: false, generatorOn: false, panelsSanded: false });
  });

  it("starts with nothing shed by MIRA", () => {
    expect(startMission(1).shed).toEqual([]);
  });

  it("starts calm, with nothing planned yet and an objective for every day", () => {
    const { crises, forecasts, upcoming, plannedDay, crisesOpened, storm, snake, kit, objectives } = startMission(1);
    expect(crises).toEqual([]);
    expect(forecasts).toEqual([]);
    expect(upcoming).toEqual([]);
    expect({ plannedDay, crisesOpened, storm, snake }).toEqual({ plannedDay: 0, crisesOpened: 0, storm: null, snake: null });
    expect(kit).toMatchObject({ day: 0, checked: [], faulty: null });
    for (let day = 1; day <= RAID_DAYS; day += 1) {
      expect(objectives.some((objective) => objective.day === day && !objective.done)).toBe(true);
    }
    expect(objectives.every((objective) => objective.progress === 0)).toBe(true);
  });

  it("starts with nothing noted of the vigilance of the explorer", () => {
    expect(startMission(1).vigilance).toEqual({ reactions: [], idleSeconds: 0, takeover: null });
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
