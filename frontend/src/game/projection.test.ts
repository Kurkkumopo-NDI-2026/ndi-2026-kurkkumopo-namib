import { describe, expect, it } from "vitest";
import { openCrisis } from "./decisions";
import {
  compare,
  DUSK,
  expectedEnergy,
  KEEP_MINUTES,
  LUCKY_SEED,
  project,
  remembered,
  STEP_MINUTES,
  UNLUCKY_SEED,
} from "./projection";
import { draw } from "./random";
import { DAY_START, type Forecast, type MissionState, startMission } from "./state";
import { tick } from "./tick";

/** The demo mission at a minute of its first day, the day already planned. */
function at(minute: number, seed = 2019): MissionState {
  return { ...startMission(seed), minute, plannedDay: 1 };
}

const STORM: Forecast = { kind: "sandstorm", day: 1, minute: 15 * 60, probability: 0.7 };
const TIRED = { reactions: [], idleSeconds: 100000, takeover: null };

function draws(seed: number, count: number): number[] {
  const values: number[] = [];
  let current = seed;
  for (let index = 0; index < count; index += 1) {
    const next = draw(current);
    values.push(next.value);
    current = next.seed;
  }
  return values;
}

describe("project", () => {
  it("plays the day to dusk with the real tick", () => {
    const start = at(7 * 60);
    let state = start;
    while (state.minute < DUSK) {
      state = tick(state, Math.min(STEP_MINUTES, DUSK - state.minute));
    }
    const { calm, forecast } = project(start);
    expect(forecast).toBeNull();
    expect(calm.minute).toBe(DUSK);
    expect(calm.energy).toBeCloseTo(state.resources.energy);
    expect(calm.water).toBeCloseTo(state.resources.water);
    expect(calm.fuel).toBe(state.resources.fuel);
    expect(calm.machines.scout).toEqual({
      battery: state.machines.scout.battery,
      status: state.machines.scout.status,
      deployed: state.machines.scout.deployed,
    });
    expect(calm.objective).toBe(0);
    expect(calm.risk).toEqual({ machines: [], panels: false });
    expect(calm.low.energy).toBeLessThanOrEqual(calm.energy);
  });

  it("never depends on the seed nor on what is not announced yet", () => {
    const planned: Forecast = { kind: "snake", day: 1, minute: 9 * 60, probability: 1 };
    const one = { ...at(6 * 60, 1), forecasts: [STORM] };
    const other = { ...at(6 * 60, 987654), forecasts: [STORM], upcoming: [planned], plannedDay: 0 };
    expect(project(other)).toEqual(project(one));
    const crisis = openCrisis(one, "sandstorm");
    const otherCrisis = openCrisis({ ...one, seed: 42 }, "sandstorm");
    expect(project(otherCrisis)).toEqual(project(crisis));
    const choice = { type: "choose", crisis: 1, option: 2 } as const;
    expect(compare(otherCrisis, choice)).toEqual(compare(crisis, choice));
  });

  it("stops early at a minute of the day, and never past dusk nor before now", () => {
    expect(project(at(7 * 60), 9 * 60).calm.minute).toBe(9 * 60);
    expect(project(at(7 * 60), 2000).calm.minute).toBe(DUSK);
    expect(project(at(7 * 60), 6 * 60).calm.minute).toBe(7 * 60);
  });

  it("branches on an announced storm, weighted by its reliability", () => {
    const morning: Forecast = { ...STORM, minute: 8 * 60 };
    // In the cool of the morning, before the heat breaks the scout down whatever happens.
    const projection = project({ ...at(7 * 60), forecasts: [morning] }, 9 * 60 + 30);
    expect(projection.forecast).toMatchObject({ kind: "sandstorm", minute: 8 * 60, probability: 0.7 });
    const stormy = projection.forecast!.outlook;
    // Nobody answers: the explorer is alert, the camp carries on and the gusts break the turbines.
    expect(stormy.energy).toBeLessThan(projection.calm.energy);
    expect(stormy.risk).toEqual({ machines: ["scout"], panels: true });
    expect(expectedEnergy(projection)).toBeCloseTo(0.7 * stormy.energy + 0.3 * projection.calm.energy);
    expect(expectedEnergy({ ...projection, forecast: null })).toBe(projection.calm.energy);
  });

  it("takes the earliest forecast of the day before dusk only", () => {
    const late: Forecast = { ...STORM, minute: 17 * 60 };
    const yesterday: Forecast = { ...STORM, day: 0 };
    expect(project({ ...at(12 * 60), forecasts: [late, STORM, yesterday] }).forecast?.minute).toBe(15 * 60);
    expect(project({ ...at(12 * 60), forecasts: [STORM, late] }).forecast?.minute).toBe(15 * 60);
    expect(project({ ...at(12 * 60), forecasts: [late] }, 16 * 60).forecast).toBeNull();
  });

  it("closes a crisis open from the start as nobody answered: safest option for a tired explorer", () => {
    const storm = openCrisis(at(8 * 60), "sandstorm");
    const alert = project(storm, 9 * 60).calm;
    expect(alert.machines.scout.deployed).toBe(true);
    expect(alert.risk.machines).toEqual(["scout"]);
    const tired = project({ ...storm, vigilance: TIRED }, 9 * 60).calm;
    expect(tired.machines.scout.deployed).toBe(false);
    expect(tired.risk).toEqual({ machines: [], panels: false });
  });

  it("tells when MIRA starts shedding and what", () => {
    const drained = { ...at(17 * 60), resources: { ...at(17 * 60).resources, energy: 0.3 } };
    const { calm } = project(drained);
    expect(calm.shedding).not.toBeNull();
    expect(calm.shedding!.minute).toBeGreaterThanOrEqual(17 * 60);
    expect(calm.shedding!.devices[0]).toBe("lab");
    expect(calm.low.minute).toBeGreaterThan(17 * 60);
  });

  it("tells at dusk what MIRA would shed over the night", () => {
    const evening = { ...at(19 * 60), resources: { ...at(19 * 60).resources, energy: 2 } };
    expect(project(evening).calm.night.length).toBeGreaterThan(0);
    expect(project(evening, 19 * 60 + 30).calm.night).toEqual([]);
  });

  it("follows the explorer until a heat stroke ends the mission", () => {
    const hot = at(12 * 60);
    const unCooled = { ...hot, devices: { ...hot.devices, climate: { ...hot.devices.climate, standby: true } } };
    const { calm } = project(unCooled);
    expect(calm.lost).toBe("heat");
    expect(calm.minute).toBeLessThan(DUSK);
    expect(calm.temperature).toBeGreaterThanOrEqual(40);
    expect(calm.night).toEqual([]);
    expect(project({ ...hot, outcome: "won" }).calm.minute).toBe(12 * 60);
  });

  it("follows the hydration down once the water is gone", () => {
    const dry = { ...at(12 * 60), resources: { ...at(12 * 60).resources, water: 0 } };
    expect(project(dry).calm.hydration).toBeLessThan(100);
  });

  it("has no objective on a day without one", () => {
    expect(project({ ...at(12 * 60), objectives: [] }).calm.objective).toBeNull();
  });
});

describe("compare", () => {
  it("gives the projection without the order and with it", () => {
    const state = at(10 * 60);
    const { without, with: withOrder } = compare(state, { type: "standby", device: "lab", standby: true });
    expect(without).toEqual(project(state));
    expect(withOrder.calm.energy).toBeGreaterThan(without.calm.energy);
  });

  it("plays what a choice leaves to chance with both seeds", () => {
    const storm = openCrisis(at(8 * 60), "sandstorm");
    const shelter = compare(storm, { type: "choose", crisis: 1, option: 0 }, 9 * 60).with.calm;
    expect(shelter.risk).toEqual({ machines: [], panels: false });
    const carryOn = compare(storm, { type: "choose", crisis: 1, option: 2 }, 9 * 60).with.calm;
    expect(carryOn.risk).toEqual({ machines: ["scout"], panels: true });
  });

  it("plays a day of watch in a bounded number of steps", () => {
    // Measured on a laptop: a day in 5-minute steps takes 0.35 ms, a projection 0.45 ms and a comparison 0.8 ms.
    // The bound only catches a loop that would not end.
    expect((DUSK - DAY_START) / STEP_MINUTES).toBeLessThanOrEqual(180);
    const state = { ...at(6 * 60), forecasts: [STORM] };
    const start = performance.now();
    compare(state, { type: "generator", on: true });
    expect(performance.now() - start).toBeLessThan(1000);
  });
});

describe("the seeds of a projection", () => {
  it("draw nothing bad, then everything bad, for the first eight draws", () => {
    expect(draws(LUCKY_SEED, 8).every((value) => value >= 0.7)).toBe(true);
    expect(draws(UNLUCKY_SEED, 8).every((value) => value < 0.15)).toBe(true);
  });
});

describe("remembered", () => {
  it("computes again once the clock moved on or a control changed", () => {
    let runs = 0;
    const energy = remembered((state) => {
      runs += 1;
      return project(state).calm.energy;
    });
    const state = at(10 * 60);
    const first = energy(state);
    expect(energy({ ...state, minute: state.minute + 1 })).toBe(first);
    expect(runs).toBe(1);
    energy({ ...state, minute: state.minute + KEEP_MINUTES });
    expect(runs).toBe(2);
    const lab = { ...state.devices.lab, standby: true };
    energy({ ...state, minute: state.minute + KEEP_MINUTES, devices: { ...state.devices, lab } });
    expect(runs).toBe(3);
  });
});
