import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { openCrisis } from "./decisions";
import { type Machine, type MachineId, type MissionState, startMission } from "./state";
import { runVigilance } from "./vigilance";

function withMachine(id: MachineId, change: Partial<Machine>): MissionState {
  const start = startMission(1);
  return { ...start, machines: { ...start.machines, [id]: { ...start.machines[id], ...change } } };
}

describe("applyCommand", () => {
  it("puts a device on standby and back, leaving the others alone", () => {
    const start = startMission(1);
    const saved = applyCommand(start, { type: "standby", device: "lab", standby: true });
    expect(saved.devices.lab.standby).toBe(true);
    expect(saved.devices.climate).toBe(start.devices.climate);
    expect(applyCommand(saved, { type: "standby", device: "lab", standby: false }).devices.lab.standby).toBe(false);
  });

  it("takes a device the player turns back on off the list of what MIRA shed", () => {
    const start = startMission(1);
    const lab = { ...start.devices.lab, standby: true };
    const shed: MissionState = { ...start, devices: { ...start.devices, lab }, shed: ["lab", "monitors"] };
    const back = applyCommand(shed, { type: "standby", device: "lab", standby: false });
    expect(back.devices.lab.standby).toBe(false);
    expect(back.shed).toEqual(["monitors"]);
  });

  it("folds the solar panels", () => {
    expect(applyCommand(startMission(1), { type: "foldPanels", folded: true }).camp.panelsFolded).toBe(true);
  });

  it("brakes the wind turbines", () => {
    expect(applyCommand(startMission(1), { type: "brakeTurbines", braked: true }).camp.turbinesBraked).toBe(true);
  });

  it("shelters the camp from a storm with one lever, and puts it back to work", () => {
    const sheltered = applyCommand(startMission(1), { type: "shelter", on: true });
    expect(sheltered.camp).toMatchObject({ panelsFolded: true, turbinesBraked: true });
    const back = applyCommand(sheltered, { type: "shelter", on: false });
    expect(back.camp).toMatchObject({ panelsFolded: false, turbinesBraked: false });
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

  it("does not send out a machine that is down, but lets it be fetched", () => {
    const broken = withMachine("mule", { status: "down" });
    expect(applyCommand(broken, { type: "deploy", machine: "mule", deployed: true })).toBe(broken);
    const stranded = withMachine("mule", { status: "down", deployed: true });
    const fetched = applyCommand(stranded, { type: "deploy", machine: "mule", deployed: false });
    expect(fetched.machines.mule.deployed).toBe(false);
  });

  it("repairs a docked machine with a spare part", () => {
    const repaired = applyCommand(withMachine("mule", { status: "down", overheat: 150 }), {
      type: "repair",
      machine: "mule",
    });
    expect(repaired.machines.mule).toMatchObject({ status: "ok", overheat: 0, deployed: false });
    expect(repaired.resources.parts).toBe(startMission(1).resources.parts - 1);
  });

  it("refuses a repair without a part, for a machine out or for a sound one", () => {
    const out = withMachine("scout", { status: "degraded", deployed: true });
    expect(applyCommand(out, { type: "repair", machine: "scout" })).toBe(out);
    expect(applyCommand(out, { type: "repair", machine: "drone2" })).toBe(out);
    const degraded = withMachine("mule", { status: "degraded" });
    const noParts: MissionState = { ...degraded, resources: { ...degraded.resources, parts: 0 } };
    expect(applyCommand(noParts, { type: "repair", machine: "mule" })).toBe(noParts);
  });

  it("closes the crisis a decision was taken on", () => {
    const crisis = { kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const state: MissionState = { ...startMission(1), crises: [{ ...crisis, id: 1 }, { ...crisis, id: 2 }] };
    expect(applyCommand(state, { type: "choose", crisis: 1, option: 0 }).crises.map(({ id }) => id)).toEqual([2]);
  });

  it("carries out the option chosen: the safe one calls the robots back before the storm", () => {
    const state = openCrisis(startMission(1), "sandstorm");
    const chosen = applyCommand(state, { type: "choose", crisis: 1, option: 0 });
    expect(chosen.crises).toEqual([]);
    expect(chosen.machines.scout.deployed).toBe(false);
    expect(chosen.storm).not.toBeNull();
  });

  it("takes every order as a sign of activity, even one that changes nothing", () => {
    const idle = runVigilance(startMission(1), 120);
    expect(applyCommand(idle, { type: "generator", on: true }).vigilance.idleSeconds).toBe(0);
    expect(applyCommand(idle, { type: "repair", machine: "scout" }).vigilance.idleSeconds).toBe(0);
  });

  it("takes a photo from the survey drone, lost far from the canyon but still an order of the explorer", () => {
    const idle = runVigilance(startMission(1), 120);
    const shot = applyCommand(idle, { type: "photo" });
    expect(shot.survey).toBe(idle.survey);
    expect(shot.vigilance.idleSeconds).toBe(0);
  });

  it("ignores orders once the mission is over", () => {
    const lost: MissionState = { ...startMission(1), outcome: "lost" };
    expect(applyCommand(lost, { type: "generator", on: true })).toBe(lost);
  });
});
