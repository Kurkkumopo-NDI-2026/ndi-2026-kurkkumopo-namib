import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { FLYERS, muleLeg, muleTrip, type TripName } from "../scene/routes";

/** Names of the machines as the screens write them. */
export const MACHINE_NAMES: Readonly<Record<MachineId, string>> = {
  mule: "MULE QRX16",
  scout: "CH2019",
  drone1: "DRONE 1",
  drone2: "DRONE 2",
};

/** What a machine is doing: in two or three words, and in a full line. */
export interface Activity {
  readonly short: string;
  readonly long: string;
}

/** Where the mule goes and what it does there, on the trips to the site of an objective. */
const TRIP_WORDS: Readonly<Record<Exclude<TripName, "round">, { readonly to: string; readonly at: string }>> = {
  panels: { to: "VERS LES PANNEAUX", at: "NETTOYAGE DES PANNEAUX" },
  samples: { to: "VERS LE SITE DE RELEVES", at: "RELEVES EN COURS" },
};

function muleAtWork(mission: MissionState): Activity {
  const trip = muleTrip(mission);
  if (trip === "round") {
    return { short: "Ronde", long: "RONDE DANS LES DUNES" };
  }
  const leg = muleLeg(mission);
  if (leg === "out") {
    return { short: "En route", long: `EN ROUTE ${TRIP_WORDS[trip].to}` };
  }
  return leg === "work" ? { short: "Au travail", long: TRIP_WORDS[trip].at } : { short: "Retour", long: "RETOUR AU CAMP" };
}

function atWork(mission: MissionState, id: MachineId): Activity {
  if (id === "scout") {
    return { short: "Ronde", long: "RONDE AUTOUR DU CAMP" };
  }
  if (id === "mule") {
    return muleAtWork(mission);
  }
  const survey = mission.objectives.some(({ id: objective, day, done }) => objective === "survey" && day === mission.day && !done);
  return survey ? { short: "Cartographie", long: "CARTOGRAPHIE DE LA DUNE 7" } : { short: "En vol", long: "SURVOL DES DUNES" };
}

function docked(mission: MissionState, id: MachineId): Activity {
  const flyer = FLYERS.includes(id);
  const [short, place] = flyer ? ["Au sol", "AU SOL"] : ["Au camp", "AU CAMP"];
  if (mission.snake?.recalled.includes(id)) {
    return { short: "À l'abri", long: `${place}, A L'ABRI DU SERPENT` };
  }
  const charger = mission.devices[flyer ? "droneCharger" : "robotCharger"];
  const charging = mission.machines[id].battery < 100 && !charger.standby && mission.resources.energy > 0;
  return charging ? { short: "En charge", long: `${place}, EN CHARGE` } : { short, long: `${place}, EN ATTENTE` };
}

/** What a machine is doing, as the mission stands. */
export function machineActivity(mission: MissionState, id: MachineId): Activity {
  const { deployed, status } = mission.machines[id];
  if (status === "down") {
    return { short: "En panne", long: deployed ? "EN PANNE" : "EN PANNE, AU CAMP" };
  }
  const activity = deployed ? atWork(mission, id) : docked(mission, id);
  return status === "degraded" ? { short: "Dégradé", long: `${activity.long}, MODE DEGRADE` } : activity;
}

/** The machine followed by the drone feed, or `null` for the whole camp. */
export type Subject = MachineId | null;

/** What the drone feed shows: "MULE QRX16 : EN ROUTE VERS LES PANNEAUX", or the camp and how many machines are out. */
export function feedCaption(mission: MissionState, subject: Subject): string {
  if (subject === null) {
    const out = MACHINE_IDS.filter((id) => mission.machines[id].deployed).length;
    return `CAMP : ${out} MACHINE${out > 1 ? "S" : ""} DEHORS SUR ${MACHINE_IDS.length}`;
  }
  return `${MACHINE_NAMES[subject]} : ${machineActivity(mission, subject).long}`;
}

/** The drone shown on the visor: the first one out, or the first one when both are docked. */
export function shownDrone(mission: MissionState): MachineId {
  return FLYERS.find((id) => mission.machines[id].deployed) ?? "drone1";
}
