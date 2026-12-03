import { describe, expect, it } from "vitest";
import { openCrisis, STORM_MINUTES } from "../game/decisions";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { STORM_WIND } from "../game/weather";
import { ANSWERS, type Topic } from "./answers";

const MISSION = startMission(2019);
const AFTERNOON = 14 * 60;

function withMachine(mission: MissionState, id: MachineId, change: Partial<Machine>): MissionState {
  return { ...mission, machines: { ...mission.machines, [id]: { ...mission.machines[id], ...change } } };
}

function said(topic: Topic, mission: MissionState): string {
  const { lines, advice } = ANSWERS[topic](mission);
  return [...lines, advice.text].join(" ");
}

function why(topic: Topic, mission: MissionState): string {
  return ANSWERS[topic](mission).advice.why.join(" ");
}

describe("status", () => {
  it("gives the water, Stéphane, the energy and the cockpit", () => {
    expect(ANSWERS.status(MISSION).lines).toEqual([
      "EAU 12.0 L, HYDRATATION 100 %.",
      "CORPS 37.0 C, COCKPIT CLIMATISE.",
      "STOCK 8.0 KWH, DEFICIT 2375 W.",
    ]);
  });

  it("tells a surplus and a cockpit that is not cooled", () => {
    const climate = { ...MISSION.devices.climate, standby: true };
    const text = said("status", { ...MISSION, minute: AFTERNOON, devices: { ...MISSION.devices, climate } });
    expect(text).toContain("COCKPIT NON CLIMATISE.");
    expect(text).toContain("SURPLUS");
    expect(text).toContain("REMETS LA CLIMATISATION.");
  });
});

describe("weather", () => {
  it("reads the sky at the mission clock, with no storm announced", () => {
    expect(ANSWERS.weather(MISSION).lines).toEqual([
      "05:00 AIR 21 C, SOL 22 C.",
      "VENT 9 KM/H, HUMIDITE 30 %, SOLEIL 0 %.",
      "AUCUNE TEMPETE ANNONCEE.",
    ]);
    expect(ANSWERS.weather(MISSION).advice.text).toBe("FAIS TRAVAILLER LES ROBOTS AU FRAIS.");
    expect(ANSWERS.weather({ ...MISSION, minute: AFTERNOON }).advice.text).toBe("GARDE LES ROBOTS AU CAMP.");
  });

  it("gives the forecasts with their hour and how sure they are", () => {
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 15 * 60 + 20, probability: 0.7 };
    const mission = { ...MISSION, minute: 13 * 60 + 30, forecasts: [forecast] };
    expect(said("weather", mission)).toContain("TEMPETE DE SABLE PREVUE A 15:20, SURE A 70 %.");
    expect(said("weather", mission)).toContain("PREPARE LE CAMP AVANT 15:20.");
    expect(why("weather", mission)).toContain("REPLIE LES PANNEAUX");
  });

  it("tells a storm in progress and until when", () => {
    const mission = { ...MISSION, minute: 15 * 60, storm: { day: 1, until: 15 * 60 + STORM_MINUTES } };
    expect(said("weather", mission)).toContain(`VENT ${STORM_WIND} KM/H`);
    expect(said("weather", mission)).toContain("TEMPETE DE SABLE JUSQU'A 16:30.");
    expect(said("weather", mission)).toContain("GARDE LES MACHINES AU CAMP JUSQU'A 16:30.");
    expect(why("weather", mission)).toContain("LES EOLIENNES NON FREINEES CASSENT");
  });
});

describe("checklist", () => {
  it("gives the objective of the day, what it needs, and the tally", () => {
    const docked = withMachine(MISSION, "drone1", { deployed: false });
    expect(ANSWERS.checklist(docked).lines).toEqual([
      "JOUR 1 : Cartographier la dune 7 au drone.",
      "FAIT A 0 %. IL FAUT Drone 1 OU Drone 2 DEHORS.",
      "OBJECTIFS ATTEINTS : 0 SUR 4. SCORE 479.",
    ]);
  });

  it("ticks off a done objective, and copes with a day without one", () => {
    const objectives = MISSION.objectives.map((objective) => ({ ...objective, done: objective.day === 1, progress: 1 }));
    const text = said("checklist", { ...MISSION, objectives });
    expect(text).toContain("FAIT A 100 %. ATTEINT. OBJECTIFS ATTEINTS : 1 SUR 4.");
    expect(said("checklist", { ...MISSION, day: 5 })).toContain("AUCUN OBJECTIF AUJOURD'HUI.");
  });
});

describe("alerts", () => {
  it("has nothing to report on a fresh mission", () => {
    expect(ANSWERS.alerts(MISSION).lines).toEqual(["RIEN A SIGNALER."]);
  });

  it("reports what goes wrong, the most urgent advice last", () => {
    const shed = { ...MISSION, shed: ["lab" as const] };
    const broken = withMachine(withMachine(shed, "mule", { status: "down" }), "drone2", { battery: 10 });
    const crisis = openCrisis(broken, "sandstorm");
    const text = said("alerts", crisis);
    expect(text).toContain("Tempête de sable sur le camp : 30 S.");
    expect(text).toContain("MIRA A COUPE : Labo.");
    expect(text).toContain("Mule QrX16 EN PANNE.");
    expect(text).toContain("Drone 2 : BATTERIE 10 %.");
    expect(text).toContain("DECIDE :");
  });

  it("watches the camp, the water and the body", () => {
    const camp = { ...MISSION.camp, turbinesBroken: true, panelsSanded: true, panelsFolded: true };
    const mission = { ...MISSION, camp, resources: { ...MISSION.resources, water: 1 } };
    const hot = { ...mission, explorer: { hydration: 80, temperature: 39.2 } };
    expect(ANSWERS.alerts(mission).lines).toEqual([
      "EOLIENNES CASSEES.",
      "PANNEAUX ENSABLES.",
      "PANNEAUX REPLIES SANS TEMPETE.",
      "EAU BASSE : 1.0 L.",
    ]);
    expect(ANSWERS.alerts(hot).lines).toEqual([
      "EOLIENNES CASSEES.",
      "PANNEAUX ENSABLES.",
      "PANNEAUX REPLIES SANS TEMPETE.",
      "ET 2 AUTRES ALERTES.",
    ]);
    const storm = { ...mission, storm: { day: 1, until: 16 * 60 } };
    expect(ANSWERS.alerts(storm).lines).not.toContain("PANNEAUX REPLIES SANS TEMPETE.");
  });
});

describe("robots", () => {
  it("gives one line per machine, with nothing to do while they are fine", () => {
    expect(ANSWERS.robots(MISSION).lines).toEqual([
      "Mule QrX16 : 100 %, AU CAMP, OK.",
      "Éclaireur CH2019 : 100 %, DEHORS, OK.",
      "Drone 1 : 100 %, DEHORS, OK.",
      "Drone 2 : 100 %, AU CAMP, OK.",
    ]);
    expect(ANSWERS.robots(MISSION).advice.text).toBe("TOUT TOURNE, RIEN A FAIRE.");
    expect(why("robots", MISSION)).toContain("SOUS 20 %");
  });

  it("advises on a machine in trouble", () => {
    const degraded = withMachine(MISSION, "drone2", { status: "degraded" });
    expect(said("robots", degraded)).toContain("Drone 2 : 100 %, AU CAMP, DEGRADE. REPARE Drone 2.");
  });
});
