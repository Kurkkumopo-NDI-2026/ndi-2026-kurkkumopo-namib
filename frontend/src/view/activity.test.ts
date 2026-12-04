import { describe, expect, it } from "vitest";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { feedCaption, machineActivity, shownDrone } from "./activity";

const start = startMission(1);

function withMachine(id: MachineId, change: Partial<Machine>, base: MissionState = start): MissionState {
  return { ...base, machines: { ...base.machines, [id]: { ...base.machines[id], ...change } } };
}

/** The mule out on a day, the work of every objective that far along. */
function muleOut(day: number, progress = 0): MissionState {
  const objectives = start.objectives.map((objective) => ({ ...objective, progress }));
  return withMachine("mule", { deployed: true }, { ...start, day, objectives });
}

describe("machineActivity", () => {
  it("follows the mule on its trip to the panels and back", () => {
    expect(machineActivity(muleOut(2), "mule")).toEqual({ short: "En route", long: "EN ROUTE VERS LES PANNEAUX" });
    expect(machineActivity(muleOut(2, 0.5), "mule")).toEqual({ short: "Au travail", long: "NETTOYAGE DES PANNEAUX" });
    expect(machineActivity(muleOut(2, 0.8), "mule")).toEqual({ short: "Retour", long: "RETOUR AU CAMP" });
  });

  it("names the site of the samples, or the dunes on a day without work for the mule", () => {
    expect(machineActivity(muleOut(3), "mule").long).toBe("EN ROUTE VERS LE SITE DE RELEVES");
    expect(machineActivity(muleOut(1), "mule")).toEqual({ short: "Ronde", long: "RONDE DANS LES DUNES" });
  });

  it("sends the scout round the camp", () => {
    expect(machineActivity(start, "scout")).toEqual({ short: "Ronde", long: "RONDE AUTOUR DU CAMP" });
  });

  it("maps the dune with a drone out on the day of the survey, and flies over the dunes otherwise", () => {
    expect(machineActivity(start, "drone1")).toEqual({ short: "Cartographie", long: "CARTOGRAPHIE DE LA DUNE 7" });
    expect(machineActivity({ ...start, day: 2 }, "drone1")).toEqual({ short: "En vol", long: "SURVOL DES DUNES" });
  });

  it("tells whether a docked machine charges or waits", () => {
    expect(machineActivity(start, "drone2")).toEqual({ short: "Au sol", long: "AU SOL, EN ATTENTE" });
    expect(machineActivity(start, "mule")).toEqual({ short: "Au camp", long: "AU CAMP, EN ATTENTE" });
    const low = withMachine("drone2", { battery: 40 });
    expect(machineActivity(low, "drone2")).toEqual({ short: "En charge", long: "AU SOL, EN CHARGE" });
    const off = { ...low, devices: { ...low.devices, droneCharger: { ...low.devices.droneCharger, standby: true } } };
    expect(machineActivity(off, "drone2").short).toBe("Au sol");
    const flat = { ...low, resources: { ...low.resources, energy: 0 } };
    expect(machineActivity(flat, "drone2").short).toBe("Au sol");
  });

  it("keeps the robots called back by a snake under shelter", () => {
    const snake = { ...start, snake: { day: 1, until: 900, recalled: ["mule" as const] } };
    expect(machineActivity(snake, "mule")).toEqual({ short: "À l'abri", long: "AU CAMP, A L'ABRI DU SERPENT" });
    expect(machineActivity(snake, "drone2").short).toBe("Au sol");
  });

  it("says when a machine is broken down, out there or at the camp", () => {
    expect(machineActivity(withMachine("mule", { status: "down", deployed: true }), "mule")).toEqual({
      short: "En panne",
      long: "EN PANNE",
    });
    expect(machineActivity(withMachine("mule", { status: "down" }), "mule").long).toBe("EN PANNE, AU CAMP");
  });

  it("adds the degraded mode to what the machine does", () => {
    expect(machineActivity(withMachine("scout", { status: "degraded" }), "scout")).toEqual({
      short: "Dégradé",
      long: "RONDE AUTOUR DU CAMP, MODE DEGRADE",
    });
  });
});

describe("feedCaption", () => {
  it("names the followed machine and what it does", () => {
    expect(feedCaption(withMachine("mule", { status: "down", deployed: true }), "mule")).toBe("MULE QRX16 : EN PANNE");
    expect(feedCaption(start, "drone2")).toBe("DRONE 2 : AU SOL, EN ATTENTE");
  });

  it("counts the machines out when the camp is filmed", () => {
    expect(feedCaption(start, null)).toBe("CAMP : 2 MACHINES DEHORS SUR 4");
    expect(feedCaption(withMachine("drone1", { deployed: false }), null)).toBe("CAMP : 1 MACHINE DEHORS SUR 4");
  });
});

describe("shownDrone", () => {
  it("shows the first drone out, or the first drone when none is", () => {
    expect(shownDrone(start)).toBe("drone1");
    const second = withMachine("drone2", { deployed: true }, withMachine("drone1", { deployed: false }));
    expect(shownDrone(second)).toBe("drone2");
    expect(shownDrone(withMachine("drone1", { deployed: false }))).toBe("drone1");
  });
});
