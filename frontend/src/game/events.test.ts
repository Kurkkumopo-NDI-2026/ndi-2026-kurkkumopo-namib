import { describe, expect, it } from "vitest";
import { openCrisis } from "./decisions";
import { events, MAX_CRISES } from "./events";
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
    storms.push(...run({ ...startMission(seed), day }).upcoming);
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
