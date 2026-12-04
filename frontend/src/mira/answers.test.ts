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
      "ENERGIE 8.0 KWH, DEFICIT 2375 W.",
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
      "VENT 9 KM/H, HUMIDITE 30 %.",
      "SOLEIL 0 %, PAS DE TEMPETE.",
    ]);
    expect(ANSWERS.weather(MISSION).advice.text).toBe("SORS LES ROBOTS AU FRAIS.");
    expect(ANSWERS.weather({ ...MISSION, minute: AFTERNOON }).advice.text).toBe("GARDE LES ROBOTS AU CAMP.");
  });

  it("gives the forecasts with their hour and how sure they are", () => {
    const forecast = { kind: "sandstorm" as const, day: 1, minute: 15 * 60 + 20, probability: 0.7 };
    const mission = { ...MISSION, minute: 13 * 60 + 30, forecasts: [forecast] };
    expect(said("weather", mission)).toContain("TEMPETE PREVUE A 15:20, FIABLE A 70 %.");
    expect(said("weather", mission)).toContain("PREPARE LE CAMP AVANT 15:20.");
    expect(why("weather", mission)).toContain("TIRE LE LEVIER ABRI : PANNEAUX ET EOLIENNES,");
  });

  it("tells a storm in progress and until when", () => {
    const mission = { ...MISSION, minute: 15 * 60, storm: { day: 1, until: 15 * 60 + STORM_MINUTES } };
    expect(said("weather", mission)).toContain(`VENT ${STORM_WIND} KM/H`);
    expect(said("weather", mission)).toContain("SOLEIL 9 %, TEMPETE JUSQU'A 16:30.");
    expect(said("weather", mission)).toContain("TOUT AU CAMP JUSQU'A 16:30.");
    expect(why("weather", mission)).toContain("LES EOLIENNES NON FREINEES CASSENT");
  });
});

describe("checklist", () => {
  it("gives the objective of the day, what it needs, and the tally", () => {
    const docked = withMachine(MISSION, "drone1", { deployed: false });
    expect(ANSWERS.checklist(docked).lines).toEqual([
      "Cartographier la dune 7 au drone.",
      "FAIT A 0 %, IL FAUT Drone 1 OU Drone 2 SUR LA DUNE 7.",
      "OBJECTIFS ATTEINTS : 0 SUR 4. TIENS JUSQU'AU SOIR.",
      "Paquetage : contrôle au lever du jour.",
    ]);
  });

  it("tells of a snake near the camp and of a faulty item of the kit", () => {
    const kit = { ...MISSION.kit, day: 1, faulty: "beacon" as const, level: 34 };
    const text = said("alerts", { ...MISSION, kit, snake: { day: 1, until: 9 * 60, recalled: [] } });
    expect(text).toContain("SERPENT PRES DU CAMP, ROBOTS A L'ABRI.");
    expect(text).toContain("Paquetage : BALISE : PILE A 34 %.");
  });

  it("ticks off a done objective, and copes with a day without one", () => {
    const objectives = MISSION.objectives.map((objective) => ({ ...objective, done: objective.day === 1, progress: 1 }));
    const text = said("checklist", { ...MISSION, objectives });
    expect(text).toContain("FAIT A 100 %, ATTEINT. OBJECTIFS ATTEINTS : 1 SUR 4. TIENS JUSQU'AU SOIR.");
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
    expect(text).toContain("J'AI COUPE : Labo.");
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
  it("gives one line per machine and where the map is, with nothing to do while they are fine", () => {
    expect(ANSWERS.robots(MISSION).lines).toEqual([
      "Mule QrX16 : 100 %, AU CAMP, OK.",
      "Éclaireur CH2019 : 100 %, DEHORS, OK.",
      "Drone 1 : 100 %, DEHORS, OK.",
      "Drone 2 : 100 %, AU CAMP, OK.",
      "CARTE : ECRAN A GAUCHE DU BUREAU.",
    ]);
    expect(ANSWERS.robots(MISSION).advice.text).toBe("TOUT TOURNE, RIEN A FAIRE.");
    expect(why("robots", MISSION)).toContain("SOUS 20 %");
  });

  it("advises on a machine in trouble", () => {
    const degraded = withMachine(MISSION, "drone2", { status: "degraded" });
    expect(said("robots", degraded)).toContain("Drone 2 : 100 %, AU CAMP, DEGRADE. CARTE : ECRAN A GAUCHE DU BUREAU. REPARE Drone 2.");
  });
});

/** A camp running only its antenna and its screens: the batteries carry it through the night. */
function quiet(mission: MissionState): MissionState {
  const off = (id: "climate" | "droneCharger" | "robotCharger" | "lab") => ({ ...mission.devices[id], standby: true });
  const devices = {
    ...mission.devices,
    climate: off("climate"),
    droneCharger: off("droneCharger"),
    robotCharger: off("robotCharger"),
    lab: off("lab"),
  };
  return { ...mission, devices };
}

describe("energy", () => {
  it("gives production by source, consumption, and what the night would cut", () => {
    expect(ANSWERS.energy(MISSION).lines).toEqual([
      "SOLAIRE 0 W, EOLIEN 225 W.",
      "CONSOMMATION 2600 W, DEFICIT 2375 W.",
      "LA NUIT, JE COUPERAIS Labo, Recharge drones, Recharge robots, Mur d'écrans.",
    ]);
    expect(ANSWERS.energy(MISSION).advice.text).toBe("SURVEILLE LE STOCK.");
    expect(why("energy", MISSION)).toBe("DEFICIT 2375 W, 8.0 KWH EN STOCK : VIDE DANS 3.4 H AU RYTHME ACTUEL.");
  });

  it("counts the generator and the devices on standby", () => {
    const mission = quiet({ ...MISSION, camp: { ...MISSION.camp, generatorOn: true } });
    expect(ANSWERS.energy(mission).lines).toEqual([
      "SOLAIRE 0 W, EOLIEN 225 W, GROUPE ELECTROGENE 1000 W.",
      "CONSOMMATION 450 W, SURPLUS 775 W.",
      "EN VEILLE : Climatisation cockpit, Recharge drones, Recharge robots, Labo.",
      "LA NUIT PASSERAIT SANS COUPURE.",
    ]);
    expect(ANSWERS.energy(mission).advice.text).toBe("SURPLUS : RECHARGE LES MACHINES AU CAMP.");
    expect(why("energy", mission)).toBe("PRODUCTION 1225 W POUR 450 W : LE STOCK MONTE, JUSQU'A 12 KWH.");
  });

  it("warns when the batteries are about to run out", () => {
    const low = { ...MISSION, resources: { ...MISSION.resources, energy: 1 } };
    expect(ANSWERS.energy(low).advice.text).toBe("TIRE LE LEVIER ECO OU DEMARRE LE GROUPE ELECTROGENE.");
  });
});

describe("night", () => {
  it("tells what the night would cost as things stand", () => {
    expect(ANSWERS.night(MISSION).lines).toEqual([
      "TU BOIS 0.6 L, RESTE 11.4 L.",
      "JE COUPERAIS : Labo, Recharge drones, Recharge robots, Mur d'écrans.",
      "PERDRAIENT 25 % DEHORS : Éclaireur CH2019, Drone 1.",
    ]);
    expect(ANSWERS.night(MISSION).advice.text).toBe("TIRE LE LEVIER ECO AVANT 20:00.");
    expect(why("night", MISSION)).toContain("9 H SANS SOLEIL A 2600 W DEMANDENT PLUS QUE LES 8.0 KWH EN STOCK.");
  });

  it("asks to bring the machines in once the batteries hold", () => {
    const mission = quiet(MISSION);
    expect(ANSWERS.night(mission).lines[1]).toBe("LES BATTERIES TIENDRAIENT.");
    expect(ANSWERS.night(mission).advice.text).toBe("RENTRE Éclaireur CH2019, Drone 1 AVANT 20:00.");
    expect(why("night", mission)).toContain("DEHORS, UNE MACHINE PERD 25 % LA NUIT.");
  });

  it("is ready when everything is in, even with the water gone", () => {
    const docked = withMachine(withMachine(quiet(MISSION), "scout", { deployed: false }), "drone1", { deployed: false });
    const dry = { ...docked, resources: { ...docked.resources, water: 0.3 } };
    expect(ANSWERS.night(dry).lines).toEqual([
      "TU BOIS 0.6 L, RESTE 0.0 L.",
      "LES BATTERIES TIENDRAIENT.",
      "TOUTES LES MACHINES SONT AU CAMP.",
    ]);
    expect(ANSWERS.night(dry).advice.text).toBe("LE CAMP EST PRET POUR LA NUIT.");
  });
});
