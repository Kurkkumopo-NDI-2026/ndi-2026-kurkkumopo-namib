import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { DEVICE_IDS, type MissionState, startMission } from "../game/state";
import { aimText, bindControl, CONTROLS, type ControlTarget } from "./controlLayout";

const mission = startMission(1);

function withCamp(camp: Partial<MissionState["camp"]>): MissionState {
  return { ...mission, camp: { ...mission.camp, ...camp } };
}

describe("CONTROLS", () => {
  it("has one switch per device on the left, and a launch button per machine on the right", () => {
    const switches = CONTROLS.filter((control) => control.kind === "switch");
    expect(switches.map((control) => control.target)).toEqual(DEVICE_IDS.map((device) => ({ kind: "device", device })));
    expect(switches.every((control) => control.side === -1)).toBe(true);
    const machines = CONTROLS.filter((control) => control.target.kind === "machine");
    expect(machines.map((control) => control.plate)).toEqual(["MULE", "ÉCLAIREUR", "DRONE 1", "DRONE 2"]);
    expect(machines.every((control) => control.kind === "button" && control.side === 1)).toBe(true);
  });

  it("has a lever for the panels, a brake for the turbines and a button for the generator", () => {
    const kinds = Object.fromEntries(CONTROLS.map((control) => [control.target.kind, control.kind]));
    expect(kinds).toMatchObject({ panels: "lever", turbines: "brake", generator: "button" });
  });

  it("gives every control its own node name and its own place on its panel", () => {
    expect(new Set(CONTROLS.map((control) => control.name)).size).toBe(CONTROLS.length);
    const places = CONTROLS.map((control) => `${control.side} ${control.x.toFixed(3)} ${control.z}`);
    expect(new Set(places).size).toBe(CONTROLS.length);
    expect(CONTROLS.every((control) => Math.abs(control.x) < 0.27 && Math.abs(control.z) < 0.12)).toBe(true);
  });
});

describe("bindControl", () => {
  it("puts a running device on standby, then back to work", () => {
    const lab: ControlTarget = { kind: "device", device: "lab" };
    const running = bindControl(lab, mission);
    expect(running).toEqual({
      name: "Labo",
      on: true,
      lamp: "green",
      order: { type: "standby", device: "lab", standby: true },
      action: "mettre en veille",
    });
    const asleep = bindControl(lab, applyCommand(mission, running.order));
    expect(asleep).toMatchObject({ on: false, lamp: "amber", action: "remettre en marche" });
    expect(asleep.order).toEqual({ type: "standby", device: "lab", standby: false });
  });

  it("launches a docked machine and recalls one out at work, its lamp showing its state", () => {
    expect(bindControl({ kind: "machine", machine: "mule" }, mission)).toMatchObject({
      name: "Mule QrX16",
      on: false,
      lamp: "green",
      order: { type: "deploy", machine: "mule", deployed: true },
      action: "lancer",
    });
    const scout = { ...mission.machines.scout, status: "degraded" as const };
    const tired = { ...mission, machines: { ...mission.machines, scout } };
    expect(bindControl({ kind: "machine", machine: "scout" }, tired)).toMatchObject({
      on: true,
      lamp: "amber",
      order: { type: "deploy", machine: "scout", deployed: false },
      action: "rappeler",
    });
    const drone1 = { ...mission.machines.drone1, status: "down" as const };
    const broken = { ...mission, machines: { ...mission.machines, drone1 } };
    expect(bindControl({ kind: "machine", machine: "drone1" }, broken).lamp).toBe("red");
  });

  it("folds the deployed panels and deploys the folded ones", () => {
    expect(bindControl({ kind: "panels" }, mission)).toMatchObject({
      name: "Panneaux solaires",
      on: true,
      lamp: "green",
      order: { type: "foldPanels", folded: true },
      action: "replier",
    });
    expect(bindControl({ kind: "panels" }, withCamp({ panelsFolded: true }))).toMatchObject({
      on: false,
      lamp: "amber",
      order: { type: "foldPanels", folded: false },
      action: "déployer",
    });
  });

  it("pulls the brake of the turbines, and shows them broken in red", () => {
    expect(bindControl({ kind: "turbines" }, mission)).toMatchObject({
      name: "Éoliennes",
      on: false,
      lamp: "green",
      order: { type: "brakeTurbines", braked: true },
      action: "serrer le frein",
    });
    expect(bindControl({ kind: "turbines" }, withCamp({ turbinesBraked: true }))).toMatchObject({
      on: true,
      lamp: "amber",
      order: { type: "brakeTurbines", braked: false },
      action: "desserrer le frein",
    });
    expect(bindControl({ kind: "turbines" }, withCamp({ turbinesBroken: true })).lamp).toBe("red");
  });

  it("starts the generator, and stops it once it runs", () => {
    expect(bindControl({ kind: "generator" }, mission)).toMatchObject({
      name: "Groupe électrogène",
      on: false,
      lamp: "off",
      order: { type: "generator", on: true },
      action: "démarrer",
    });
    expect(bindControl({ kind: "generator" }, withCamp({ generatorOn: true }))).toMatchObject({
      on: true,
      lamp: "green",
      order: { type: "generator", on: false },
      action: "arrêter",
    });
  });

  it("binds every control of the board", () => {
    for (const control of CONTROLS) {
      expect(bindControl(control.target, mission).name).not.toBe("");
    }
  });
});

it("tells on the visor what a click on the control does", () => {
  expect(aimText(bindControl({ kind: "device", device: "lab" }, mission))).toBe("Labo : mettre en veille");
});
