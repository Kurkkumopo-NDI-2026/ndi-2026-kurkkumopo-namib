import { describe, expect, it } from "vitest";
import { GENERATOR_WATTS, powerBalance, SOLAR_PEAK_WATTS, WIND_WATTS_PER_KMH } from "./power";
import { type Camp, type MissionState, startMission } from "./state";
import { weatherAt } from "./weather";

const NOON = 12 * 60;

function camp(minute: number, changes: Partial<Camp> = {}): MissionState {
  const start = startMission(1);
  return { ...start, minute, camp: { ...start.camp, ...changes } };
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
