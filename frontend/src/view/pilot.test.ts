import { describe, expect, it } from "vitest";
import { type MachineId, type MissionState, startMission } from "../game/state";
import { DESTINATIONS, destinations, followable, menuLines, pilotAction } from "./pilot";

const start = startMission(1);

function out(mission: MissionState, ...ids: MachineId[]): MissionState {
  const machines = { ...mission.machines };
  for (const id of ids) {
    machines[id] = { ...machines[id], deployed: true };
  }
  return { ...mission, machines };
}

describe("followable", () => {
  it("lists the machines out but the survey drone, in a fixed order", () => {
    expect(followable(start)).toEqual(["scout"]);
    expect(followable(out(start, "mule", "drone2"))).toEqual(["mule", "scout", "drone2"]);
  });
});

describe("pilotAction", () => {
  it("opens the list of the zones on G and the list of the machines on F, by place on the keyboard", () => {
    expect(pilotAction(null, "KeyG", start)).toEqual({ kind: "menu", menu: "goto" });
    expect(pilotAction(null, "KeyF", start)).toEqual({ kind: "menu", menu: "follow" });
    expect(pilotAction("goto", "KeyF", start)).toEqual({ kind: "menu", menu: "follow" });
  });

  it("asks to map on C and stops the autopilot on X", () => {
    expect(pilotAction(null, "KeyC", start)).toEqual({ kind: "engage", autopilot: { mode: "map" } });
    expect(pilotAction(null, "KeyX", start)).toEqual({ kind: "engage", autopilot: null });
    expect(pilotAction("goto", "KeyX", start)).toEqual({ kind: "engage", autopilot: null });
  });

  it("closes a list on Escape or on its own letter", () => {
    expect(pilotAction("goto", "Escape", start)).toEqual({ kind: "menu", menu: null });
    expect(pilotAction("goto", "KeyG", start)).toEqual({ kind: "menu", menu: null });
    expect(pilotAction("follow", "KeyF", start)).toEqual({ kind: "menu", menu: null });
  });

  it("picks a zone or a machine by its digit, on the top row or the keypad", () => {
    expect(pilotAction("goto", "Digit1", start)).toEqual({ kind: "engage", autopilot: { mode: "goto", zone: "dune7" } });
    expect(pilotAction("goto", "Numpad5", start)).toEqual({
      kind: "engage",
      autopilot: { mode: "goto", zone: "helisurface" },
    });
    const mule = pilotAction("follow", "Digit1", out(start, "mule"));
    expect(mule).toEqual({ kind: "engage", autopilot: { mode: "follow", machine: "mule" } });
  });

  it("keeps a list open on a digit past its end, so that the camera does not switch", () => {
    expect(pilotAction("goto", "Digit6", start)).toEqual({ kind: "menu", menu: "goto" });
    expect(pilotAction("follow", "Digit2", start)).toEqual({ kind: "menu", menu: "follow" });
  });

  it("leaves the other keys alone, and the digits while no list is open", () => {
    expect(pilotAction(null, "Digit1", start)).toBeNull();
    expect(pilotAction(null, "Escape", start)).toBeNull();
    expect(pilotAction("goto", "KeyW", start)).toBeNull();
    expect(pilotAction("goto", "Digit0", start)).toBeNull();
    expect(pilotAction("goto", "NumpadEnter", start)).toBeNull();
  });
});

describe("menuLines", () => {
  it("lists the zones with their digit, uppercase without accents", () => {
    expect(menuLines("goto", start)).toEqual([
      "ALLER A :",
      "1 DUNE 7",
      "2 CAMP",
      "3 CHAMP SOLAIRE",
      "4 SITE DE PRELEVEMENT",
      "5 HELISURFACE",
    ]);
    expect(DESTINATIONS).toHaveLength(5);
  });

  it("adds the sites discovered after the zones, the last four found", () => {
    const sites = ["belvedere", "seep", "mouth", "arch", "wreck"] as const;
    const found = sites.map((site) => ({ site, day: 1, minute: 300 }));
    const explored = { ...start, exploration: { ...start.exploration, found } };
    expect(destinations(explored)).toEqual([...DESTINATIONS, "seep", "mouth", "arch", "wreck"]);
    expect(menuLines("goto", explored).slice(-2)).toEqual(["8 ARCHE DE PIERRE", "9 EPAVE DU BALLON-SONDE"]);
    expect(pilotAction("goto", "Digit6", explored)).toEqual({ kind: "engage", autopilot: { mode: "goto", zone: "seep" } });
  });

  it("lists the machines out, or says there is none", () => {
    expect(menuLines("follow", out(start, "mule", "drone2"))).toEqual(["SUIVRE :", "1 MULE QRX16", "2 CH2019", "3 DRONE 2"]);
    const alone = { ...start, machines: { ...start.machines, scout: { ...start.machines.scout, deployed: false } } };
    expect(menuLines("follow", alone)).toEqual(["SUIVRE :", "AUCUNE MACHINE DEHORS"]);
    expect(menuLines(null, start)).toEqual([]);
  });
});
