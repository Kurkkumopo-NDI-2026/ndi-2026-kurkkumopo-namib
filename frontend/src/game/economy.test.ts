import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { openCrisis } from "./decisions";
import { economize, isNeeded, setEconomy } from "./economy";
import { powerBalance } from "./power";
import { DEVICE_IDS, type DeviceId, type MachineId, type MissionState, startMission } from "./state";
import { tick } from "./tick";

function standing(state: MissionState): DeviceId[] {
  return DEVICE_IDS.filter((id) => state.devices[id].standby);
}

function withBattery(state: MissionState, id: MachineId, battery: number, deployed = false): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], battery, deployed } } };
}

describe("isNeeded", () => {
  const start = startMission(1);

  it("always needs the air conditioning and the wall of screens, never the lab", () => {
    expect(isNeeded(start, "climate")).toBe(true);
    expect(isNeeded(start, "monitors")).toBe(true);
    expect(isNeeded(start, "lab")).toBe(false);
  });

  it("needs a charger while one of its machines waits at the camp short of full", () => {
    expect(isNeeded(start, "droneCharger")).toBe(false);
    expect(isNeeded(withBattery(start, "drone2", 60), "droneCharger")).toBe(true);
    expect(isNeeded(withBattery(start, "drone2", 60, true), "droneCharger")).toBe(false);
    expect(isNeeded(start, "robotCharger")).toBe(false);
    expect(isNeeded(withBattery(start, "mule", 99), "robotCharger")).toBe(true);
  });

  it("needs the antenna for the report, and while something threatens the camp", () => {
    expect(isNeeded(start, "antenna")).toBe(false);
    expect(isNeeded({ ...start, day: 4 }, "antenna")).toBe(true);
    const reported = start.objectives.map((objective) => ({ ...objective, done: true }));
    expect(isNeeded({ ...start, day: 4, objectives: reported }, "antenna")).toBe(false);
    expect(isNeeded(openCrisis(start, "sandstorm"), "antenna")).toBe(true);
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 900, probability: 0.5 };
    expect(isNeeded({ ...start, forecasts: [forecast] }, "antenna")).toBe(true);
    expect(isNeeded({ ...start, storm: { day: 1, until: 900 } }, "antenna")).toBe(true);
  });

  it("needs the antenna while the QG reads the photos of the canyon, not before nor after", () => {
    const photos = (shots: readonly number[], analysis: number): MissionState => ({
      ...start,
      survey: { ...start.survey, shots, analysis },
    });
    expect(isNeeded(photos([0, 1], 0), "antenna")).toBe(false);
    expect(isNeeded(photos([0, 1, 2], 0.5), "antenna")).toBe(true);
    expect(isNeeded(photos([0, 1, 2], 1), "antenna")).toBe(false);
  });
});

describe("the economy mode", () => {
  it("puts on standby at once what the camp does not need, and saves its watts", () => {
    const start = startMission(1);
    const saving = setEconomy(start, true);
    expect(saving.modes.economy).toBe(true);
    expect(standing(saving)).toEqual(["antenna", "droneCharger", "robotCharger", "lab"]);
    expect(powerBalance(saving).consumption).toBe(powerBalance(start).consumption - 1400);
  });

  it("brings a device back once the camp needs it, as time goes by", () => {
    const saving = setEconomy(startMission(1), true);
    const landed = withBattery(saving, "drone1", 50);
    expect(economize(landed).devices.droneCharger.standby).toBe(false);
    expect(tick(landed, 1).devices.droneCharger.standby).toBe(false);
  });

  it("does nothing while it is off, or while every device already stands as it should", () => {
    const start = startMission(1);
    expect(economize(start)).toBe(start);
    const saving = setEconomy(start, true);
    expect(economize(saving)).toBe(saving);
  });

  it("leaves what MIRA shed for lack of energy to her", () => {
    const start = startMission(1);
    const shed: MissionState = {
      ...start,
      devices: { ...start.devices, monitors: { ...start.devices.monitors, standby: true } },
      shed: ["monitors"],
    };
    expect(setEconomy(shed, true).devices.monitors.standby).toBe(true);
    expect(setEconomy(setEconomy(shed, true), false).devices.monitors.standby).toBe(true);
  });

  it("brings everything back once it is pushed off", () => {
    const back = setEconomy(setEconomy(startMission(1), true), false);
    expect(back.modes.economy).toBe(false);
    expect(standing(back)).toEqual([]);
  });

  it("is an order of the switchboard, left as soon as the player switches a device himself", () => {
    const saving = applyCommand(startMission(1), { type: "economy", on: true });
    expect(saving.modes.economy).toBe(true);
    const antenna = applyCommand(saving, { type: "standby", device: "antenna", standby: false });
    expect(antenna.modes.economy).toBe(false);
    expect(tick(antenna, 1).devices.antenna.standby).toBe(false);
  });
});
