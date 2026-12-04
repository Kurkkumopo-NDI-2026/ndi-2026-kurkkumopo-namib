import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { aimText, bindControl, CONTROLS } from "./controlLayout";

const mission = startMission(1);

function withCamp(camp: Partial<MissionState["camp"]>): MissionState {
  return { ...mission, camp: { ...mission.camp, ...camp } };
}

function withMachine(state: MissionState, id: MachineId, change: Partial<Machine>): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], ...change } } };
}

describe("CONTROLS", () => {
  it("has eight controls: the camp on the left, a launch button per machine on the right", () => {
    expect(CONTROLS).toHaveLength(8);
    const left = CONTROLS.filter((control) => control.side === -1);
    expect(left.map((control) => [control.target.kind, control.kind, control.plate])).toEqual([
      ["economy", "lever", "ÉCO"],
      ["shelter", "brake", "ABRI"],
      ["generator", "button", "GROUPE"],
      ["repair", "button", "RÉPARER"],
    ]);
    const machines = CONTROLS.filter((control) => control.target.kind === "machine");
    expect(machines.map((control) => control.plate)).toEqual(["MULE", "ÉCLAIREUR", "DRONE 1", "DRONE 2"]);
    expect(machines.every((control) => control.kind === "button" && control.side === 1)).toBe(true);
  });

  it("gives every control its own node name and its own place on its panel", () => {
    expect(new Set(CONTROLS.map((control) => control.name)).size).toBe(CONTROLS.length);
    const places = CONTROLS.map((control) => `${control.side} ${control.x.toFixed(3)} ${control.z}`);
    expect(new Set(places).size).toBe(CONTROLS.length);
    expect(CONTROLS.every((control) => Math.abs(control.x) < 0.2 && Math.abs(control.z) < 0.12)).toBe(true);
  });
});

describe("bindControl", () => {
  it("lets MIRA put on standby what is not needed with one lever, and brings everything back", () => {
    const off = bindControl({ kind: "economy" }, mission);
    expect(off).toEqual({
      name: "Mode économie",
      on: false,
      lamp: "off",
      order: { type: "economy", on: true },
      action: "MIRA met en veille ce qui ne sert pas",
    });
    const on = bindControl({ kind: "economy" }, applyCommand(mission, off.order));
    expect(on).toMatchObject({ on: true, lamp: "green", order: { type: "economy", on: false }, action: "tout rallumer" });
  });

  it("shelters panels and turbines together, and shows the turbines broken in red", () => {
    expect(bindControl({ kind: "shelter" }, mission)).toMatchObject({
      name: "Abri tempête",
      on: false,
      lamp: "green",
      order: { type: "shelter", on: true },
      action: "replier les panneaux, freiner les éoliennes",
    });
    expect(bindControl({ kind: "shelter" }, withCamp({ panelsFolded: true }))).toMatchObject({
      on: false,
      lamp: "amber",
      order: { type: "shelter", on: true },
    });
    expect(bindControl({ kind: "shelter" }, withCamp({ panelsFolded: true, turbinesBraked: true }))).toMatchObject({
      on: true,
      lamp: "amber",
      order: { type: "shelter", on: false },
      action: "redéployer panneaux et éoliennes",
    });
    expect(bindControl({ kind: "shelter" }, withCamp({ turbinesBroken: true })).lamp).toBe("red");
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

  it("launches a docked machine and recalls one out at work, its lamp showing its state", () => {
    expect(bindControl({ kind: "machine", machine: "mule" }, mission)).toMatchObject({
      name: "Mule QrX16",
      on: false,
      lamp: "green",
      order: { type: "deploy", machine: "mule", deployed: true },
      action: "lancer",
    });
    expect(bindControl({ kind: "machine", machine: "scout" }, withMachine(mission, "scout", { status: "degraded" }))).toMatchObject({
      on: true,
      lamp: "amber",
      order: { type: "deploy", machine: "scout", deployed: false },
      action: "rappeler",
    });
    expect(bindControl({ kind: "machine", machine: "drone1" }, withMachine(mission, "drone1", { status: "down" })).lamp).toBe(
      "red",
    );
  });

  it("repairs the broken machine at the camp, the worst first, and asks to recall one still out", () => {
    expect(bindControl({ kind: "repair" }, mission)).toMatchObject({ lamp: "off", action: "rien à réparer" });
    const nothing = bindControl({ kind: "repair" }, mission).order;
    expect(applyCommand(mission, nothing).machines).toBe(mission.machines);
    const outside = withMachine(mission, "scout", { status: "down" });
    expect(bindControl({ kind: "repair" }, outside)).toMatchObject({
      name: "Éclaireur CH2019",
      lamp: "amber",
      order: { type: "repair", machine: "scout" },
      action: "à rappeler d'abord au camp",
    });
    const worn = withMachine(withMachine(outside, "mule", { status: "degraded" }), "drone2", { status: "down" });
    expect(bindControl({ kind: "repair" }, worn)).toMatchObject({
      name: "Drone 2",
      lamp: "red",
      order: { type: "repair", machine: "drone2" },
      action: "réparer (3 pièces)",
    });
    const last = { ...worn, resources: { ...worn.resources, parts: 1 } };
    expect(bindControl({ kind: "repair" }, last).action).toBe("réparer (1 pièce)");
    expect(applyCommand(worn, bindControl({ kind: "repair" }, worn).order).machines.drone2.status).toBe("ok");
  });

  it("binds every control of the board", () => {
    for (const control of CONTROLS) {
      expect(bindControl(control.target, mission).name).not.toBe("");
    }
  });
});

it("tells on the visor what a click on the control does", () => {
  expect(aimText(bindControl({ kind: "generator" }, mission))).toBe("Groupe électrogène : démarrer");
});
