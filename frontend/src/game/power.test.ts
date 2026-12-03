import { describe, expect, it } from "vitest";
import {
  GENERATOR_LITRES_PER_HOUR,
  GENERATOR_WATTS,
  NIGHT_HOURS,
  nightShedding,
  powerBalance,
  RESTORE_CLIMATE_KWH,
  RESTORE_KWH,
  runPower,
  SANDED_SHARE,
  SHED_ORDER,
  SOLAR_PEAK_WATTS,
  WIND_WATTS_PER_KMH,
} from "./power";
import { type Camp, DAY_END, DAY_START, type DeviceId, ENERGY_CAPACITY, type MissionState, type Resources, startMission } from "./state";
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

/** Runs the power of the camp from ten minutes before dusk to the next dawn, as `tick` does. */
function overnight(state: MissionState): MissionState {
  const before = { ...state, minute: DAY_END - 10 };
  return runPower({ ...before, day: before.day + 1, minute: DAY_START }, 30, before);
}

function onStandby(state: MissionState, ids: readonly DeviceId[]): MissionState {
  const devices = { ...state.devices };
  for (const id of ids) {
    devices[id] = { ...devices[id], standby: true };
  }
  return { ...state, devices };
}

const FULL = stocked(startMission(1), { energy: ENERGY_CAPACITY });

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
    expect(powerBalance(camp(NOON + 45)).solar).toBe(SOLAR_PEAK_WATTS);
    expect(powerBalance(camp(19 * 60 + 30)).solar).toBe(0);
    expect(powerBalance(camp(24 * 60 + NOON)).solar).toBe(powerBalance(camp(NOON)).solar);
  });

  it("loses most of the sun in a sandstorm and part of it on sanded panels", () => {
    const clear = powerBalance(camp(NOON)).solar;
    expect(powerBalance({ ...camp(NOON), storm: { day: 1, until: NOON + 90 } }).solar).toBeLessThan(clear / 5);
    expect(powerBalance(camp(NOON, { panelsSanded: true })).solar).toBe(Math.round(clear * SANDED_SHARE));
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

describe("giving shed devices back", () => {
  function shedAll(state: MissionState): MissionState {
    const devices = Object.fromEntries(
      SHED_ORDER.map((id) => [id, { ...state.devices[id], standby: true }]),
    ) as MissionState["devices"];
    return { ...state, devices, shed: [...SHED_ORDER] };
  }

  it("switches the air conditioning back on first, as soon as the batteries hold a little", () => {
    const dark = shedAll(stocked(camp(NOON), { energy: RESTORE_CLIMATE_KWH }));
    const after = runPower({ ...dark, minute: NOON + 15 }, 15, dark);
    expect(after.devices.climate.standby).toBe(false);
    expect(after.shed).not.toContain("climate");
    expect(after.devices.antenna.standby).toBe(true);
  });

  it("waits for half-full batteries before the rest, most important first", () => {
    const start = stocked(camp(NOON), { energy: RESTORE_KWH - 1 });
    const low: MissionState = { ...shedAll(start), devices: { ...shedAll(start).devices, climate: start.devices.climate } };
    const waiting = { ...low, shed: low.shed.filter((id) => id !== "climate") };
    expect(runPower({ ...waiting, minute: NOON + 15 }, 15, waiting).devices.antenna.standby).toBe(true);
    const full = stocked(waiting, { energy: RESTORE_KWH + 1 });
    const after = runPower({ ...full, minute: NOON + 15 }, 15, full);
    expect(after.devices.antenna.standby).toBe(false);
    expect(after.devices.monitors.standby).toBe(true);
  });

  it("leaves alone what the player put on standby", () => {
    const start = stocked(camp(NOON), { energy: ENERGY_CAPACITY });
    const chosen: MissionState = { ...start, devices: { ...start.devices, lab: { ...start.devices.lab, standby: true } } };
    expect(runPower({ ...chosen, minute: NOON + 15 }, 15, chosen).devices.lab.standby).toBe(true);
  });

  it("gives back one device at a time, so the night does not undo the shedding", () => {
    const dark = shedAll(stocked(camp(DAY_END - 1), { energy: ENERGY_CAPACITY }));
    const morning = runPower({ ...dark, day: 2, minute: DAY_START }, 1, dark);
    expect(morning.shed).toContain("lab");
  });
});

describe("the night", () => {
  it("lasts nine hours", () => {
    expect(NIGHT_HOURS).toBe(9);
  });

  it("needs more than full batteries with everything left on", () => {
    const after = overnight(FULL);
    expect(after.shed).toEqual(["lab", "droneCharger", "robotCharger"]);
    expect(after.resources.energy).toBeGreaterThan(0);
    expect(after.devices.climate.standby).toBe(false);
  });

  it("goes by without shedding when the player chose what stays on", () => {
    const after = overnight(onStandby(FULL, ["lab", "droneCharger", "robotCharger"]));
    expect(after.shed).toEqual([]);
    expect(after.resources.energy).toBeGreaterThan(0);
    expect(after.resources.energy).toBeLessThan(2);
  });

  it("goes by on the generator when the batteries alone would not do", () => {
    const state = onStandby(FULL, ["lab", "droneCharger"]);
    expect(overnight(state).shed).toEqual(["robotCharger"]);
    const after = overnight({ ...state, camp: { ...state.camp, generatorOn: true } });
    expect(after.shed).toEqual([]);
    expect(after.resources.fuel).toBeCloseTo(10 - (10 / 60 + NIGHT_HOURS) * GENERATOR_LITRES_PER_HOUR);
  });

  it("only counts the end of the day up to dusk", () => {
    const before = { ...FULL, minute: DAY_END - 10 };
    const won = runPower({ ...before, minute: DAY_END, outcome: "won" }, 30, before);
    expect(won.resources.energy).toBeCloseTo(run(before, 10).resources.energy);
  });
});

describe("nightShedding", () => {
  it("tells what the night would shed as things stand", () => {
    expect(nightShedding(FULL)).toEqual(["lab", "droneCharger", "robotCharger"]);
  });

  it("leaves out what is already shed", () => {
    expect(nightShedding({ ...onStandby(FULL, ["lab"]), shed: ["lab"] })).toEqual(["droneCharger", "robotCharger"]);
  });
});
