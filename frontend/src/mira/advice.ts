import { DRONE_RETURN_BATTERY, HEAT_LIMIT, OVERHEAT_DEGRADED, OVERHEAT_DOWN } from "../game/machines";
import { powerBalance, SHED_ORDER } from "../game/power";
import {
  MACHINE_IDS,
  type Machine,
  type MachineId,
  type MachineStatus,
  type MissionState,
  type Objective,
} from "../game/state";
import { HEAT_STROKE, HOT_AIR, isCooled, NIGHT_WATER } from "../game/survival";
import { weatherOf } from "../game/weather";
import { currentStep, objectiveGuide } from "../view/guide";
import { shout } from "../view/pages";

/** What MIRA advises, and the rule with the numbers that make it true, told when asked why. */
export interface Advice {
  readonly text: string;
  readonly why: readonly string[];
}

/** Degrees under a heat stroke from which MIRA worries about Stéphane. */
const FEVER_MARGIN = 1;
/** Litres under which MIRA worries about the water: about one day of watch in a cooled cockpit. */
const LOW_WATER = 2;
/** Hours left in the batteries, at the current deficit, under which MIRA worries. */
const LOW_ENERGY_HOURS = 2;

export const STATUS_TEXT: Readonly<Record<MachineStatus, string>> = { ok: "OK", degraded: "DEGRADE", down: "EN PANNE" };

export function feverish(mission: MissionState): boolean {
  return mission.explorer.temperature >= HEAT_STROKE - FEVER_MARGIN;
}

export function thirsty(mission: MissionState): boolean {
  return mission.resources.water < LOW_WATER;
}

export function machineList(mission: MissionState): Machine[] {
  return MACHINE_IDS.map((id) => mission.machines[id]);
}

/** Why robots must not stay out in the heat. */
export const HEAT_RULE = [
  `AU-DELA DE ${HEAT_LIMIT} C DANS L'AIR, UN ROBOT DEHORS`,
  `SURCHAUFFE : DEGRADE APRES ${OVERHEAT_DEGRADED} MINUTES,`,
  `EN PANNE APRES ${OVERHEAT_DOWN} MINUTES.`,
];

/** How long the batteries last at the current deficit. */
export function drainWhy(mission: MissionState): string[] {
  const { net } = powerBalance(mission);
  const { energy } = mission.resources;
  const hours = (energy * 1000) / -net;
  return [
    `DEFICIT ${Math.round(-net)} W, ${energy.toFixed(1)} KWH EN STOCK :`,
    `VIDE DANS ${hours.toFixed(1)} H AU RYTHME ACTUEL.`,
  ];
}

function crisisAdvice(mission: MissionState): Advice | null {
  const crisis = mission.crises[0];
  if (!crisis) {
    return null;
  }
  const seconds = Math.ceil(crisis.secondsLeft);
  const fallback = crisis.options[crisis.options.length - 1];
  return {
    text: `DECIDE : ${crisis.title}, ${seconds} S.`,
    why: [`SANS CHOIX DANS ${seconds} S, JE PRENDS :`, `${fallback.label}.`, `${fallback.cost}.`],
  };
}

function explorerAdvice(mission: MissionState): Advice | null {
  const { air } = weatherOf(mission);
  const body = `CORPS A ${mission.explorer.temperature.toFixed(1)} C, COUP DE CHALEUR A ${HEAT_STROKE} C.`;
  if (!isCooled(mission) && air > HOT_AIR) {
    return {
      text: "REMETS LA CLIMATISATION.",
      why: [`AIR ${air} C : AU-DELA DE ${HOT_AIR} C SANS CLIMATISATION,`, "TON CORPS CHAUFFE.", body],
    };
  }
  if (feverish(mission)) {
    return { text: "RESTE AU FRAIS.", why: [body] };
  }
  if (thirsty(mission)) {
    const water = mission.resources.water.toFixed(1);
    return {
      text: "ECONOMISE L'EAU.",
      why: [`IL RESTE ${water} L, UNE NUIT EN BOIT ${NIGHT_WATER} L.`, "UN COCKPIT CHAUD DONNE PLUS SOIF."],
    };
  }
  return null;
}

/** Advice when the batteries are about to run out, or `null` while they hold. */
export function energyAdvice(mission: MissionState): Advice | null {
  const { net } = powerBalance(mission);
  if (net >= 0 || mission.resources.energy * 1000 >= -net * LOW_ENERGY_HOURS) {
    return null;
  }
  const next = SHED_ORDER.filter((id) => !mission.devices[id].standby)[0];
  return {
    text: "TIRE LE LEVIER ECO OU DEMARRE LE GROUPE ELECTROGENE.",
    why: [...drainWhy(mission), `PUIS JE COUPE, ${mission.devices[next].label} D'ABORD.`],
  };
}

/** Advice on a machine in trouble, or `null` when they are all fine. */
export function machineAdvice(mission: MissionState): Advice | null {
  const machines = machineList(mission);
  const { parts } = mission.resources;
  const broken = machines.find((machine) => machine.status !== "ok");
  if (broken) {
    return {
      text: `${broken.deployed ? "RAPPELLE" : "REPARE"} ${broken.label}.`,
      why: [
        `${broken.label} ${STATUS_TEXT[broken.status]}.`,
        "UNE REPARATION SE FAIT AU CAMP,",
        `AVEC UNE PIECE. IL EN RESTE ${parts}.`,
      ],
    };
  }
  const hot = weatherOf(mission).air > HEAT_LIMIT;
  const baking = machines.find((machine) => hot && machine.deployed && machine.overheat > 0);
  if (baking) {
    return {
      text: `RAPPELLE ${baking.label}.`,
      why: [...HEAT_RULE, `${baking.label} EN EST A ${Math.round(baking.overheat)} MINUTES.`],
    };
  }
  const empty = machines.find((machine) => machine.deployed && machine.battery < DRONE_RETURN_BATTERY);
  if (empty) {
    return {
      text: `RAPPELLE ${empty.label}.`,
      why: [`BATTERIE A ${Math.round(empty.battery)} %.`, "A VIDE, UNE MACHINE S'ARRETE EN PANNE."],
    };
  }
  return null;
}

/** What the work on each objective needs: one of these machines out, or the antenna on. */
const NEEDS: Readonly<Record<string, readonly MachineId[] | "antenna">> = {
  survey: ["drone1", "drone2"],
  panels: ["mule"],
  samples: ["mule"],
  report: "antenna",
};

export interface Need {
  /** What the work needs, as said to the player. */
  readonly what: string;
  /** What to do to meet it. */
  readonly action: string;
  readonly met: boolean;
}

export function needOf(objective: Objective, mission: MissionState): Need {
  const need = NEEDS[objective.id];
  if (need === "antenna") {
    const met = !mission.devices.antenna.standby && mission.resources.energy > 0;
    return { what: "L'ANTENNE ALLUMEE", action: "ALLUME L'ANTENNE", met };
  }
  const labels = need.map((id) => mission.machines[id].label).join(" OU ");
  const met = need.some((id) => mission.machines[id].deployed && mission.machines[id].status !== "down");
  // The canyon is only photographed from a drone flying over it.
  const where = objective.id === "survey" ? "AU-DESSUS DU CANYON" : "DEHORS";
  return { what: `${labels} ${where}`, action: `SORS ${labels}`, met };
}

export function todayObjective(mission: MissionState): Objective | undefined {
  return mission.objectives.find((objective) => objective.day === mission.day);
}

/** Advice on the objective of the day. */
export function objectiveAdvice(mission: MissionState): Advice {
  const today = todayObjective(mission);
  if (!today || today.done) {
    const why = ["L'OBJECTIF DU JOUR EST ATTEINT.", "MENAGE LE CAMP POUR DEMAIN."];
    return { text: "RIEN DE PLUS AUJOURD'HUI.", why };
  }
  const progress = `OBJECTIF FAIT A ${Math.round(today.progress * 100)} %.`;
  // The map of the canyon goes by steps: the one to do now, and the gesture that does it.
  const step = today.id === "survey" ? currentStep(objectiveGuide(mission)) : null;
  if (step) {
    return { text: shout(`${step.label}.`), why: [progress, shout(`${step.how}.`)] };
  }
  const need = needOf(today, mission);
  if (need.met) {
    return { text: "LAISSE LE TRAVAIL AVANCER.", why: [progress, `IL AVANCE TANT QU'IL Y A ${need.what}.`] };
  }
  return { text: `${need.action}.`, why: [progress, `IL N'AVANCE QU'AVEC ${need.what}.`] };
}

/** The most urgent advice: an open crisis, then Stéphane, then the energy, then the machines, then the day's work. */
export function urgentAdvice(mission: MissionState): Advice {
  return (
    crisisAdvice(mission) ??
    explorerAdvice(mission) ??
    energyAdvice(mission) ??
    machineAdvice(mission) ??
    objectiveAdvice(mission)
  );
}
