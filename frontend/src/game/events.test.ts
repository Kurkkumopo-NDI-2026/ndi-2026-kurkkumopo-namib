import { describe, expect, it } from "vitest";
import { openCrisis } from "./decisions";
import { events, MAX_CRISES } from "./events";
import { KIT_CHECK_MINUTE } from "./kit";
import { type Forecast, type MissionState, startMission } from "./state";

const run = (state: MissionState): MissionState => events(state, 1, state);

const storm = (minute: number, probability: number, day = 1): Forecast => ({ kind: "sandstorm", day, minute, probability });

/** A mission whose day is already planned, at a minute of the first day. */
function planned(minute: number, upcoming: readonly Forecast[] = [], forecasts: readonly Forecast[] = []): MissionState {
  return { ...startMission(1), minute, plannedDay: 1, upcoming, forecasts };
}

function plannedStorms(day: number, seeds: number): Forecast[] {
  const storms: Forecast[] = [];
  for (let seed = 0; seed < seeds; seed += 1) {
    storms.push(...run({ ...startMission(seed), day }).upcoming.filter(({ kind }) => kind === "sandstorm"));
  }
  return storms;
}

describe("events", () => {
  it("draws the events of the day once, at its first moment", () => {
    const first = run(startMission(2019));
    expect(first.plannedDay).toBe(1);
    expect(first.seed).not.toBe(2019);
    expect(run(first).seed).toBe(first.seed);
  });

  it("brings a storm on some days only, at most one a day", () => {
    const storms = plannedStorms(2, 200);
    expect(storms.length).toBeGreaterThan(90);
    expect(storms.length).toBeLessThan(150);
  });

  it("leaves the first morning calm, then blows from late morning to the end of the afternoon", () => {
    const first = plannedStorms(1, 200).map(({ minute }) => minute);
    expect(Math.min(...first)).toBeGreaterThanOrEqual(14 * 60);
    const later = plannedStorms(3, 200).map(({ minute }) => minute);
    expect(Math.min(...later)).toBeGreaterThanOrEqual(10 * 60);
    expect(Math.min(...later)).toBeLessThan(14 * 60);
    expect(Math.max(...first, ...later)).toBeLessThan(18 * 60);
  });

  it("gives each forecast a reliability from 50 to 90 %, by tenths", () => {
    const reliabilities = new Set(plannedStorms(2, 200).map(({ probability }) => probability));
    expect([...reliabilities].sort((a, b) => a - b)).toEqual([0.5, 0.6, 0.7, 0.8, 0.9]);
  });

  it("announces a storm two hours before it may come", () => {
    const coming = storm(13 * 60, 0.6);
    expect(run(planned(11 * 60 - 1, [coming]))).toMatchObject({ upcoming: [coming], forecasts: [] });
    expect(run(planned(11 * 60, [coming]))).toMatchObject({ upcoming: [], forecasts: [coming] });
  });

  it("opens the crisis when a forecast comes true, and drops the forecast", () => {
    const state = run(planned(13 * 60, [], [storm(13 * 60, 1)]));
    expect(state.forecasts).toEqual([]);
    expect(state.crises.map(({ kind }) => kind)).toEqual(["sandstorm"]);
  });

  it("drops a forecast that does not come true, with no crisis", () => {
    const state = run(planned(13 * 60, [], [storm(13 * 60, 0)]));
    expect(state.forecasts).toEqual([]);
    expect(state.crises).toEqual([]);
    expect(state.seed).not.toBe(1);
  });

  it("waits for its time", () => {
    const waiting = storm(13 * 60, 1);
    expect(run(planned(13 * 60 - 1, [], [waiting]))).toMatchObject({ forecasts: [waiting], crises: [] });
  });

  it("plans the check of the kit at six every morning, sure to happen", () => {
    const kits = run(startMission(2019)).upcoming.filter(({ kind }) => kind === "kit");
    expect(kits).toEqual([{ kind: "kit", day: 1, minute: KIT_CHECK_MINUTE, probability: 1 }]);
  });

  it("checks the kit at once, and opens a crisis only on a faulty item", () => {
    const check: Forecast = { kind: "kit", day: 1, minute: KIT_CHECK_MINUTE, probability: 1 };
    const mornings = Array.from({ length: 20 }, (_, seed) =>
      run({ ...planned(KIT_CHECK_MINUTE, [check]), seed }),
    );
    for (const morning of mornings) {
      expect(morning.kit.day).toBe(1);
      expect(morning.crises.map(({ kind }) => kind)).toEqual(morning.kit.faulty ? ["kit"] : []);
    }
    expect(new Set(mornings.map(({ crises }) => crises.length))).toEqual(new Set([0, 1]));
  });

  it("brings a snake on some mornings, found at once rather than forecast", () => {
    const snakes = Array.from({ length: 200 }, (_, seed) => run({ ...startMission(seed), day: 2 }).upcoming)
      .flat()
      .filter(({ kind }) => kind === "snake");
    expect(snakes.length).toBeGreaterThan(50);
    expect(snakes.length).toBeLessThan(110);
    expect(snakes.every(({ minute, probability }) => minute >= 7 * 60 && minute < 12 * 60 && probability === 1)).toBe(true);
    const coming: Forecast = { kind: "snake", day: 1, minute: 8 * 60, probability: 1 };
    expect(run(planned(8 * 60, [coming])).crises.map(({ kind }) => kind)).toEqual(["snake"]);
  });

  it("lets a snake go by unseen while the scout is docked", () => {
    const coming: Forecast = { kind: "snake", day: 1, minute: 8 * 60, probability: 1 };
    const docked = planned(8 * 60, [coming]);
    const state = run({ ...docked, machines: { ...docked.machines, scout: { ...docked.machines.scout, deployed: false } } });
    expect(state).toMatchObject({ crises: [], forecasts: [], upcoming: [] });
  });

  it("keeps the robots docked while a snake is near", () => {
    const near = { ...planned(8 * 60), snake: { day: 1, until: 9 * 60, recalled: [] } };
    expect(run(near).machines.scout.deployed).toBe(false);
  });

  it("never opens more than two crises at once", () => {
    const busy = openCrisis(openCrisis(planned(13 * 60, [], [storm(12 * 60, 1)]), "sandstorm"), "sandstorm");
    const state = run(busy);
    expect(state.crises).toHaveLength(MAX_CRISES);
    expect(state.forecasts).toHaveLength(1);
  });

  it("forgets the forecasts of the day before, once the night went by", () => {
    const night: MissionState = { ...planned(5 * 60, [storm(17 * 60, 1)], [storm(16 * 60, 1)]), day: 2, plannedDay: 2 };
    expect(run(night)).toMatchObject({ upcoming: [], forecasts: [], crises: [] });
  });

  it("blows the storm until its end, and no further than the night", () => {
    const blowing = { ...planned(14 * 60), storm: { day: 1, until: 15 * 60 } };
    expect(run(blowing).storm).toEqual(blowing.storm);
    expect(run({ ...blowing, minute: 15 * 60 }).storm).toBeNull();
    expect(run({ ...blowing, day: 2, plannedDay: 2, minute: 5 * 60 }).storm).toBeNull();
  });

  it("puts the camp back to work once the storm has died down", () => {
    const start = planned(14 * 60);
    const sheltered = { ...start, camp: { ...start.camp, panelsFolded: true, turbinesBraked: true } };
    const blowing = { ...sheltered, storm: { day: 1, until: 15 * 60 } };
    expect(run(blowing).camp).toMatchObject({ panelsFolded: true, turbinesBraked: true });
    expect(run({ ...blowing, minute: 15 * 60 }).camp).toMatchObject({ panelsFolded: false, turbinesBraked: false });
    expect(run(sheltered).camp).toMatchObject({ panelsFolded: true, turbinesBraked: true });
  });

  it("breaks the wind turbines left unbraked in the gusts of a storm, and keeps the drones down", () => {
    const blowing = { ...planned(14 * 60), storm: { day: 1, until: 15 * 60 } };
    const state = run(blowing);
    expect(state.camp.turbinesBroken).toBe(true);
    expect(state.machines.drone1.deployed).toBe(false);
    const braked = { ...blowing, camp: { ...blowing.camp, turbinesBraked: true } };
    expect(run(braked).camp.turbinesBroken).toBe(false);
  });

  it("leaves the turbines and the drones alone in calm weather", () => {
    const state = run(planned(14 * 60));
    expect(state.camp.turbinesBroken).toBe(false);
    expect(state.machines.drone1.deployed).toBe(true);
  });
});
