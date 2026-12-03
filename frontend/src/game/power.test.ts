import { describe, expect, it } from "vitest";
import {
  GENERATOR_LITRES_PER_HOUR,
  GENERATOR_WATTS,
  powerBalance,
  runPower,
  SHED_ORDER,
  SOLAR_PEAK_WATTS,
  WIND_WATTS_PER_KMH,
} from "./power";
import { type Camp, ENERGY_CAPACITY, type MissionState, type Resources, startMission } from "./state";
import { weatherAt } from "./weather";

const NOON = 12 * 60;

function camp(minute: number, changes: Partial<Camp> = {}): MissionState {
  const start = startMission(1);
  return { ...start, minute, camp: { ...start.camp, ...changes } };
}

function stocked(state: MissionState, changes: Partial<Resources>): MissionState {
  return { ...state, resources: { ...state.resources, ...changes } };
}

/** Runs the power of the camp over some minutes of the same day, as `tick` does. */
function run(state: MissionState, minutes: number): MissionState {
  return runPower({ ...state, minute: state.minute + minutes }, minutes, state);
}

describe("powerBalance", () => {
  it("is slightly in surplus at midday with everything running", () => {
    const { net, consumption } = powerBalance(camp(NOON));
    expect(consumption).toBe(2600);
    expect(net).toBeGreaterThan(0);
    expect(net).toBeLessThan(400);
  });

  it("follows the sun over the day", () => {
    expect(powerBalance(camp(5 * 60)).solar).toBe(0);
    expect(powerBalance(camp(8 * 60)).solar).toBeLessThan(powerBalance(camp(NOON)).solar);
    expect(powerBalance(camp(NOON + 30)).solar).toBe(SOLAR_PEAK_WATTS);
    expect(powerBalance(camp(19 * 60)).solar).toBe(0);
    expect(powerBalance(camp(24 * 60 + NOON)).solar).toBe(powerBalance(camp(NOON)).solar);
  });

  it("gets nothing from folded panels", () => {
    expect(powerBalance(camp(NOON, { panelsFolded: true })).solar).toBe(0);
  });

  it("gets wind power from the wind of the hour", () => {
    expect(powerBalance(camp(NOON)).wind).toBe(weatherAt(NOON).wind * WIND_WATTS_PER_KMH);
  });

  it("gets nothing from braked or broken turbines", () => {
    expect(powerBalance(camp(NOON, { turbinesBraked: true })).wind).toBe(0);
    expect(powerBalance(camp(NOON, { turbinesBroken: true })).wind).toBe(0);
  });

  it("gets the generator power while it runs and fuel is left", () => {
    expect(powerBalance(camp(NOON)).generator).toBe(0);
    const running = camp(NOON, { generatorOn: true });
    expect(powerBalance(running).generator).toBe(GENERATOR_WATTS);
    const dry = { ...running, resources: { ...running.resources, fuel: 0 } };
    expect(powerBalance(dry).generator).toBe(0);
  });

  it("carries the air conditioning on the generator alone", () => {
    const night = camp(2 * 60, { generatorOn: true, panelsFolded: true, turbinesBraked: true });
    expect(powerBalance(night).production).toBeGreaterThan(night.devices.climate.watts);
  });

  it("counts nothing for a device on standby", () => {
    const state = camp(NOON);
    const saved = { ...state, devices: { ...state.devices, climate: { ...state.devices.climate, standby: true } } };
    const balance = powerBalance(saved);
    expect(balance.devices.climate).toBe(0);
    expect(balance.devices.lab).toBe(250);
    expect(balance.consumption).toBe(1700);
    expect(balance.net).toBe(balance.production - 1700);
  });
});

describe("runPower", () => {
  it("drains the batteries in a deficit", () => {
    const { energy } = run(camp(5 * 60), 60).resources;
    expect(energy).toBeLessThan(8 - 2);
    expect(energy).toBeGreaterThan(8 - 2.6);
  });

  it("fills the batteries in a surplus, up to their capacity", () => {
    const state = stocked(camp(NOON), { energy: 6 });
    expect(run(state, 60).resources.energy).toBeGreaterThan(6);
    expect(run(stocked(state, { energy: ENERGY_CAPACITY - 0.01 }), 60).resources.energy).toBe(ENERGY_CAPACITY);
  });

  it("never takes the batteries below empty", () => {
    expect(run(stocked(camp(5 * 60), { energy: 0.1 }), 60).resources.energy).toBeGreaterThanOrEqual(0);
  });

  it("adds up small steps like one big step", () => {
    let state = camp(9 * 60);
    for (let step = 0; step < 120; step += 1) {
      state = run(state, 0.5);
    }
    expect(state.resources.energy).toBeCloseTo(run(camp(9 * 60), 60).resources.energy, 2);
  });

  it("burns fuel to run the generator", () => {
    const off = run(camp(NOON), 60);
    const on = run(camp(NOON, { generatorOn: true }), 60);
    expect(on.resources.fuel).toBeCloseTo(10 - GENERATOR_LITRES_PER_HOUR);
    expect(on.resources.energy - off.resources.energy).toBeCloseTo(GENERATOR_WATTS / 1000);
    expect(on.camp.generatorOn).toBe(true);
    expect(off.resources.fuel).toBe(10);
  });

  it("stops the generator when the tank runs dry", () => {
    const off = run(camp(NOON), 60);
    const dry = run(stocked(camp(NOON, { generatorOn: true }), { fuel: 0.5 }), 60);
    expect(dry.resources.fuel).toBe(0);
    expect(dry.camp.generatorOn).toBe(false);
    expect(dry.resources.energy - off.resources.energy).toBeCloseTo(GENERATOR_WATTS / 2000);
  });

  it("leaves the clock to the clock", () => {
    const after = run(camp(NOON), 30);
    expect(after).toMatchObject({ day: 1, minute: NOON + 30 });
  });
});

describe("automatic load shedding", () => {
  it("leaves every device running while the batteries hold", () => {
    const after = run(camp(5 * 60), 60);
    expect(after.shed).toEqual([]);
    expect(powerBalance(after).consumption).toBe(2600);
  });

  it("sheds the least important devices until the balance holds", () => {
    const after = run(stocked(camp(8 * 60), { energy: 0 }), 1);
    expect(after.shed).toEqual(["lab", "droneCharger", "robotCharger"]);
    expect(after.devices.robotCharger.standby).toBe(true);
    expect(after.devices.climate.standby).toBe(false);
    expect(powerBalance(after).net).toBeGreaterThanOrEqual(0);
  });

  it("sheds only what the batteries cannot carry", () => {
    const after = run(stocked(camp(10 * 60), { energy: 0.01 }), 60);
    expect(after.shed).toEqual(["lab"]);
    expect(after.resources.energy).toBeGreaterThanOrEqual(0);
  });

  it("skips devices the player already put on standby", () => {
    const state = stocked(camp(8 * 60), { energy: 0 });
    const saved = { ...state, devices: { ...state.devices, lab: { ...state.devices.lab, standby: true } } };
    expect(run(saved, 1).shed).toEqual(["droneCharger", "robotCharger"]);
  });

  it("cuts the cockpit air conditioning last", () => {
    expect(run(stocked(camp(5 * 60), { energy: 0 }), 1).shed).toEqual(SHED_ORDER);
  });
});
