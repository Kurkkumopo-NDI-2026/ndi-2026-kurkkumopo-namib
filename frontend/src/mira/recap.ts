import { NIGHT_DRAIN } from "../game/machines";
import { SITE_IDS, SITES } from "../game/sites";
import { nightShedding } from "../game/power";
import {
  type DecidedBy,
  type Decision,
  MACHINE_IDS,
  type MachineId,
  type MissionState,
  RAID_DAYS,
  type Resources,
  startMission,
} from "../game/state";
import { dayExploration } from "../game/territory";
import { nextDay } from "../game/tick";
import { VIGILANCE_LABELS, vigilanceLevel } from "../game/vigilance";
import { formatClock } from "../view/hud";
import { KIND_TEXT } from "./answers";
import { wrap } from "./conversation";
import { STATUS_TEXT } from "./advice";
import { minitelText } from "./reply";

/** Binds a number to its unit, so that a line never breaks between them. */
const NBSP = "\u00a0";

/** How MIRA starts what she types, as on the Minitel. */
export const MIRA_PROMPT = "MIRA> ";

const CLOSERS: Readonly<Record<DecidedBy, string>> = {
  explorer: "TON CHOIX",
  mira: "MON CHOIX A TA PLACE",
  timeout: "FAUTE DE REPONSE",
};

/** The stores as MIRA reads them out, each with its unit and the decimals worth telling. */
const STORES: readonly { readonly kind: keyof Resources; readonly name: string; readonly unit: string }[] = [
  { kind: "energy", name: "ENERGIE", unit: `${NBSP}KWH` },
  { kind: "water", name: "EAU", unit: `${NBSP}L` },
  { kind: "fuel", name: "CARBURANT", unit: `${NBSP}L` },
  { kind: "parts", name: "PIECES", unit: "" },
];

/** A number to the tenth, without a needless ".0". */
function tenths(value: number): string {
  return String(Math.round(value * 10) / 10);
}

/** A change, signed: "+1.2", "-0.6", or "=" when there is none worth telling. */
function change(after: number, before: number): string {
  const delta = Math.round((after - before) * 10) / 10;
  if (delta === 0) {
    return "=";
  }
  return delta > 0 ? `+${delta}` : String(delta);
}

function machineName(state: MissionState, id: MachineId): string {
  return minitelText(state.machines[id].label);
}

function machineNames(state: MissionState, ids: readonly MachineId[]): string {
  return ids.map((id) => machineName(state, id)).join(", ");
}

/** The crises closed today, from the last ones the mission keeps. */
function todayDecisions(state: MissionState): Decision[] {
  return state.decisions.filter(({ day }) => day === state.day);
}

/** Every sentence typed by MIRA: her prompt first, the next lines of a sentence under its text. */
function typed(sentences: readonly string[]): string[] {
  return sentences.flatMap((sentence) => wrap(MIRA_PROMPT + sentence, MIRA_PROMPT.length));
}

function objectiveOf(state: MissionState, day: number): string[] {
  const objective = state.objectives.find((item) => item.day === day);
  if (!objective) {
    return [];
  }
  const label = minitelText(objective.label);
  const progress = `FAIT A ${Math.floor(objective.progress * 100)}${NBSP}%`;
  return [`${label} : ${objective.done ? "ATTEINT" : progress}.`];
}

function storeLines(dawn: MissionState, dusk: MissionState): string[] {
  const told = STORES.map(({ kind, name, unit }) => {
    const value = dusk.resources[kind];
    return `${name} ${tenths(value)}${unit} (${change(value, dawn.resources[kind])})`;
  });
  return [`${told[0]}, ${told[1]}.`, `${told[2]}, ${told[3]}.`];
}

function machineLines(dawn: MissionState, dusk: MissionState): string[] {
  const changed = MACHINE_IDS.filter((id) => dusk.machines[id].status !== dawn.machines[id].status);
  const lines = changed.map((id) => {
    const status = dusk.machines[id].status;
    return `${machineName(dusk, id)} : ${status === "ok" ? "REPARE" : STATUS_TEXT[status]}.`;
  });
  if (dusk.camp.panelsSanded && !dawn.camp.panelsSanded) {
    lines.push("PANNEAUX ENSABLES.");
  }
  if (dusk.camp.turbinesBroken && !dawn.camp.turbinesBroken) {
    lines.push("EOLIENNES CASSEES PAR LE VENT.");
  }
  return lines.length > 0 ? lines : ["MACHINES ET CAMP : RIEN DE CASSE."];
}

function decisionLine({ kind, label, by }: Decision): string {
  return `${KIND_TEXT[kind]} : ${minitelText(label)}, ${CLOSERS[by]}.`;
}

function takeovers(decisions: readonly Decision[]): number {
  return decisions.filter(({ by }) => by === "mira").length;
}

function decisionLines(dusk: MissionState): string[] {
  const today = todayDecisions(dusk);
  return today.length > 0 ? today.map((decision) => decisionLine(decision)) : ["AUCUNE CRISE AUJOURD'HUI."];
}

function takeoverLine(count: number): string {
  return count > 0 ? `J'AI PRIS LA MAIN ${count} FOIS.` : "TU AS GARDE LA MAIN.";
}

function bodyLines(dusk: MissionState): string[] {
  const { temperature, hydration } = dusk.explorer;
  const level = minitelText(VIGILANCE_LABELS[vigilanceLevel(dusk)]);
  return [
    `TOI : ${tenths(temperature)}${NBSP}C, HYDRATATION ${Math.round(hydration)}${NBSP}%.`,
    `VIGILANCE : ${level}. ${takeoverLine(takeovers(todayDecisions(dusk)))}`,
  ];
}

/** What the night will cost or give, from the rules of the night applied to the mission at dusk. */
function nightLines(dusk: MissionState): string[] {
  const morning = nextDay(dusk);
  const costs = STORES.filter(({ kind }) => morning.resources[kind] !== dusk.resources[kind]).map(
    ({ kind, name, unit }) => `${name} ${change(morning.resources[kind], dusk.resources[kind])}${unit}`,
  );
  const lines = [`LA NUIT : ${costs.length > 0 ? costs.join(", ") : "RIEN NE SE CONSOMME"}.`];
  const shed = nightShedding(dusk).map((id) => minitelText(dusk.devices[id].label));
  if (shed.length > 0) {
    lines.push(`JE COUPERAI : ${shed.join(", ")}.`);
  }
  const charged = MACHINE_IDS.filter((id) => morning.machines[id].battery > dusk.machines[id].battery);
  if (charged.length > 0) {
    lines.push(`RECHARGES : ${machineNames(dusk, charged)}.`);
  }
  const outside = MACHINE_IDS.filter((id) => dusk.machines[id].deployed);
  if (outside.length > 0) {
    lines.push(`DEHORS, ${NIGHT_DRAIN}${NBSP}% DE BATTERIE EN MOINS : ${machineNames(dusk, outside)}.`);
  }
  return lines;
}

/** Tomorrow as MIRA may tell it: its objective, and only the forecasts already announced. */
function tomorrowLines(dusk: MissionState): string[] {
  const day = dusk.day + 1;
  const objective = dusk.objectives.find((item) => item.day === day);
  const announced = dusk.forecasts
    .filter((forecast) => forecast.day === day)
    .map(({ kind, minute }) => `${KIND_TEXT[kind]} ANNONCEE DEMAIN A ${formatClock(minute)}.`);
  return [
    objective ? `DEMAIN : ${minitelText(objective.label)}.` : `DEMAIN, JOUR ${day}.`,
    ...(announced.length > 0 ? announced : ["PAS DE PREVISION POUR DEMAIN : JE T'ALERTERAI."]),
  ];
}

/** What the drone revealed today, and the mule out on its way or back with a part. */
function explorationLines(dawn: MissionState, dusk: MissionState): string[] {
  const { expedition, hauled } = dusk.exploration;
  const parts = hauled.slice(dawn.exploration.hauled.length).map((site) => minitelText(SITES[site].name));
  return [
    ...dayExploration(dusk).map(minitelText),
    ...parts.map((site) => `LA MULE A RAMENE UNE PIECE : ${site}.`),
    ...(expedition ? [`LA MULE ROULE VERS ${minitelText(SITES[expedition.site].name)} : ELLE RENTRE CETTE NUIT.`] : []),
  ];
}

/**
 * MIRA's recap of a day, as typed on the black screen of the evening: the objective of the day, the stores and what
 * they changed since dawn, the machines, the crises and who answered them, the territory explored, Stéphane's state,
 * what the night will do and what she knows of tomorrow. Lines fit the tube, her prompt in front of each sentence.
 */
export function dayRecap(dawn: MissionState, dusk: MissionState): string[] {
  return typed([
    `FIN DU JOUR ${dusk.day}.`,
    ...objectiveOf(dusk, dusk.day),
    ...storeLines(dawn, dusk),
    ...machineLines(dawn, dusk),
    ...decisionLines(dusk),
    ...explorationLines(dawn, dusk),
    ...bodyLines(dusk),
    ...nightLines(dusk),
    ...tomorrowLines(dusk),
  ]);
}

/** What the raid cost against what the camp started with: the stores, and the machines that came back harmed. */
function lossLines(end: MissionState): string[] {
  const start = startMission(end.seed).resources;
  const stores = STORES.map(
    ({ kind, name, unit }) => `${name} ${tenths(end.resources[kind])}${unit} SUR ${start[kind]}`,
  );
  const harmed = MACHINE_IDS.filter((id) => end.machines[id].status !== "ok").map(
    (id) => `${machineName(end, id)} ${STATUS_TEXT[end.machines[id].status]}`,
  );
  return [
    `IL RESTE ${stores[0]}, ${stores[1]}.`,
    `${stores[2]}, ${stores[3]}.`,
    harmed.length > 0 ? `MACHINES : ${harmed.join(", ")}.` : "TOUTES LES MACHINES RENTRENT EN ETAT.",
  ];
}

/**
 * MIRA's last recap, once the raid is over: the objectives done or not, what was lost, how many days had to be played
 * again and how many times she took over.
 */
export function raidRecap(end: MissionState, restarts: number): string[] {
  const done = end.objectives.filter((objective) => objective.done).length;
  return typed([
    `${RAID_DAYS} JOURS TENUS. OBJECTIFS ATTEINTS : ${done} SUR ${end.objectives.length}.`,
    ...end.objectives.map(
      (objective) => `${objective.done ? "[X]" : "[ ]"} J${objective.day} ${minitelText(objective.label)}`,
    ),
    ...lossLines(end),
    `SITES DECOUVERTS : ${end.exploration.found.length} SUR ${SITE_IDS.length}.`,
    restarts > 0 ? `JOURS RECOMMENCES : ${restarts}.` : "AUCUN JOUR RECOMMENCE.",
    takeoverLine(end.takeovers),
    "BIEN JOUE, STEPHANE. FIN DE TRANSMISSION.",
  ]);
}
