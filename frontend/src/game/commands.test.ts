import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { type MissionState, startMission } from "./state";

describe("applyCommand", () => {
  it("puts a device on standby and back, leaving the others alone", () => {
    const start = startMission(1);
    const saved = applyCommand(start, { type: "standby", device: "lab", standby: true });
    expect(saved.devices.lab.standby).toBe(true);
    expect(saved.devices.climate).toBe(start.devices.climate);
    expect(applyCommand(saved, { type: "standby", device: "lab", standby: false }).devices.lab.standby).toBe(false);
  });

  it("folds the solar panels", () => {
    expect(applyCommand(startMission(1), { type: "foldPanels", folded: true }).camp.panelsFolded).toBe(true);
  });

  it("brakes the wind turbines", () => {
    expect(applyCommand(startMission(1), { type: "brakeTurbines", braked: true }).camp.turbinesBraked).toBe(true);
  });

  it("starts the backup generator", () => {
    expect(applyCommand(startMission(1), { type: "generator", on: true }).camp.generatorOn).toBe(true);
  });

  it("sends a machine out and calls it back", () => {
    const out = applyCommand(startMission(1), { type: "deploy", machine: "mule", deployed: true });
    expect(out.machines.mule.deployed).toBe(true);
    expect(out.machines.mule.battery).toBe(100);
    expect(applyCommand(out, { type: "deploy", machine: "mule", deployed: false }).machines.mule.deployed).toBe(false);
  });

  it("closes the crisis a decision was taken on", () => {
    const crisis = { kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const state: MissionState = { ...startMission(1), crises: [{ ...crisis, id: 1 }, { ...crisis, id: 2 }] };
    expect(applyCommand(state, { type: "choose", crisis: 1, option: 0 }).crises.map(({ id }) => id)).toEqual([2]);
  });

  it("ignores orders once the mission is over", () => {
    const lost: MissionState = { ...startMission(1), outcome: "lost" };
    expect(applyCommand(lost, { type: "generator", on: true })).toBe(lost);
  });
});
