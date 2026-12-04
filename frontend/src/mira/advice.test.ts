import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { DRONE_RETURN_BATTERY, HEAT_LIMIT, OVERHEAT_DEGRADED } from "../game/machines";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { HEAT_STROKE, HOT_AIR } from "../game/survival";
import { type Advice, energyAdvice, machineAdvice, objectiveAdvice, urgentAdvice } from "./advice";

const MISSION = startMission(2019);
/** Two in the afternoon, when the air is at its hottest. */
const AFTERNOON = 14 * 60;

function withMachine(mission: MissionState, id: MachineId, change: Partial<Machine>): MissionState {
  return { ...mission, machines: { ...mission.machines, [id]: { ...mission.machines[id], ...change } } };
}

function withClimate(mission: MissionState, standby: boolean): MissionState {
  return { ...mission, devices: { ...mission.devices, climate: { ...mission.devices.climate, standby } } };
}

function text(advice: Advice | null): string {
  return advice ? [advice.text, ...advice.why].join(" ") : "";
}

describe("urgentAdvice", () => {
  it("puts an open crisis first, with the option taken when time runs out", () => {
    const advice = urgentAdvice(withClimate(openCrisis({ ...MISSION, minute: AFTERNOON }, "sandstorm"), true));
    expect(advice.text).toBe("DECIDE : Tempête de sable sur le camp, 30 S.");
    expect(advice.why.join(" ")).toContain("Continuer et prendre le risque.");
  });

  it("then asks to cool Stéphane down in a hot cockpit", () => {
    const advice = urgentAdvice(withClimate({ ...MISSION, minute: AFTERNOON }, true));
    expect(advice.text).toBe("REMETS LA CLIMATISATION.");
    expect(text(advice)).toContain(`AU-DELA DE ${HOT_AIR} C`);
    expect(text(advice)).toContain(`COUP DE CHALEUR A ${HEAT_STROKE} C`);
  });

  it("leaves the air conditioning off while the air is mild", () => {
    expect(urgentAdvice(withClimate(MISSION, true)).text).not.toContain("CLIMATISATION");
  });

  it("then watches a fever and the water", () => {
    const fever = { ...MISSION, explorer: { hydration: 100, temperature: HEAT_STROKE - 0.5 } };
    expect(urgentAdvice(fever).text).toBe("RESTE AU FRAIS.");
    const dry = { ...MISSION, resources: { ...MISSION.resources, water: 1.24 } };
    expect(text(urgentAdvice(dry))).toContain("ECONOMISE L'EAU. IL RESTE 1.2 L, UNE NUIT EN BOIT 0.6 L.");
  });

  it("then the batteries about to run out", () => {
    const low = { ...MISSION, resources: { ...MISSION.resources, energy: 1 } };
    const advice = urgentAdvice(low);
    expect(advice.text).toContain("DEMARRE LE GROUPE");
    expect(advice.why).toEqual([
      "DEFICIT 2375 W, 1.0 KWH EN STOCK :",
      "VIDE DANS 0.4 H AU RYTHME ACTUEL.",
      "PUIS JE COUPE, Labo D'ABORD.",
    ]);
  });

  it("then the machines, then the work of the day", () => {
    expect(urgentAdvice(withMachine(MISSION, "scout", { status: "down" })).text).toBe("RAPPELLE Éclaireur CH2019.");
    expect(urgentAdvice(MISSION).text).toBe("PHOTOGRAPHIER LE CANYON 0 / 3.");
  });
});

describe("energyAdvice", () => {
  it("is quiet with a surplus or with hours of reserve", () => {
    const sunny = { ...MISSION, minute: AFTERNOON };
    expect(energyAdvice(sunny)).toBeNull();
    expect(energyAdvice(MISSION)).toBeNull();
  });

  it("names the next device MIRA would cut", () => {
    const lab = { ...MISSION.devices.lab, standby: true };
    const low = { ...MISSION, devices: { ...MISSION.devices, lab }, resources: { ...MISSION.resources, energy: 0 } };
    expect(energyAdvice(low)?.why.at(-1)).toBe("PUIS JE COUPE, Recharge drones D'ABORD.");
  });
});

describe("machineAdvice", () => {
  it("repairs a broken machine at the camp", () => {
    const advice = machineAdvice(withMachine(MISSION, "mule", { status: "degraded" }));
    expect(advice?.text).toBe("REPARE Mule QrX16.");
    expect(advice?.why).toEqual(["Mule QrX16 DEGRADE.", "UNE REPARATION SE FAIT AU CAMP,", "AVEC UNE PIECE. IL EN RESTE 3."]);
  });

  it("calls back a robot baking in the heat", () => {
    const baking = withMachine({ ...MISSION, minute: AFTERNOON }, "scout", { overheat: 12.4 });
    const advice = machineAdvice(baking);
    expect(advice?.text).toBe("RAPPELLE Éclaireur CH2019.");
    expect(text(advice)).toContain(`AU-DELA DE ${HEAT_LIMIT} C DANS L'AIR`);
    expect(text(advice)).toContain(`DEGRADE APRES ${OVERHEAT_DEGRADED} MINUTES`);
    expect(text(advice)).toContain("EN EST A 12 MINUTES.");
    expect(machineAdvice(withMachine(MISSION, "scout", { overheat: 12 }))).toBeNull();
  });

  it("calls back a machine out with a flat battery", () => {
    const flat = withMachine(MISSION, "scout", { battery: DRONE_RETURN_BATTERY - 5 });
    expect(machineAdvice(flat)?.why[0]).toBe("BATTERIE A 15 %.");
    expect(machineAdvice(withMachine(flat, "scout", { deployed: false }))).toBeNull();
  });
});

describe("objectiveAdvice", () => {
  it("asks for the machines the objective needs", () => {
    expect(text(objectiveAdvice({ ...MISSION, day: 2 }))).toContain(
      "SORS Mule QrX16. OBJECTIF FAIT A 0 %. IL N'AVANCE QU'AVEC Mule QrX16 DEHORS.",
    );
  });

  it("gives the step of the map of the canyon to do now, with its gesture", () => {
    const docked = withMachine(MISSION, "drone1", { deployed: false });
    expect(objectiveAdvice(docked)).toEqual({
      text: "LANCER UN DRONE.",
      why: ["OBJECTIF FAIT A 0 %.", "AU PUPITRE : CLIQUE LE LEVIER D'UN DRONE."],
    });
    expect(text(objectiveAdvice(MISSION))).toBe(
      "PHOTOGRAPHIER LE CANYON 0 / 3. OBJECTIF FAIT A 0 %. ECRAN DRONE : SUIS LE REPERE PHOTO, TOUCHE P.",
    );
    const photographed = { ...MISSION, survey: { ...MISSION.survey, shots: [0, 1, 2], analysis: 0.5 } };
    expect(objectiveAdvice(photographed).text).toBe("LE QG ANALYSE LES PHOTOS 50 %.");
    const charted = { ...photographed, survey: { ...photographed.survey, analysis: 1 } };
    expect(objectiveAdvice(charted).text).toBe("ENVOYER LA MULE EXPLORER LE CANYON.");
  });

  it("asks for the antenna on the last day", () => {
    const report = { ...MISSION, day: 4 };
    expect(objectiveAdvice(report).text).toBe("LAISSE LE TRAVAIL AVANCER.");
    const antenna = { ...MISSION.devices.antenna, standby: true };
    expect(text(objectiveAdvice({ ...report, devices: { ...MISSION.devices, antenna } }))).toContain(
      "ALLUME L'ANTENNE. OBJECTIF FAIT A 0 %. IL N'AVANCE QU'AVEC L'ANTENNE ALLUMEE.",
    );
    const flat = { ...report, resources: { ...MISSION.resources, energy: 0 } };
    expect(objectiveAdvice(flat).text).toBe("ALLUME L'ANTENNE.");
  });

  it("has nothing more once the objective of the day is done, or without one", () => {
    const done = MISSION.objectives.map((objective) => ({ ...objective, done: true, progress: 1 }));
    expect(objectiveAdvice({ ...MISSION, objectives: done }).text).toBe("RIEN DE PLUS AUJOURD'HUI.");
    expect(objectiveAdvice({ ...MISSION, day: 5 }).text).toBe("RIEN DE PLUS AUJOURD'HUI.");
  });
});
