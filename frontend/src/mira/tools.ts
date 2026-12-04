import type { Command } from "../game/commands";
import { compare } from "../game/projection";
import { DEVICE_IDS, type DeviceId, MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { vitalReport } from "../game/vigilance";
import { formatClock } from "../view/hud";
import { planExpedition } from "../game/expedition";
import { SITES } from "../game/sites";
import { linkUp } from "../view/mapFixes";
import { shout } from "../view/pages";
import { comparisonLines } from "./projectionText";
import { projectionSummary } from "./snapshot";

/**
 * An order the tools can give: every command but the stick and the photos of the survey drone. The levers of the
 * economy mode and of the storm shelter, and the trips of the mule, are only proposed by MIRA's own suggestions: the
 * backend does not know them, and its orders never make them.
 */
export type ToolCommand = Exclude<Command, { readonly type: "steer" | "autopilot" | "photo" }>;

/** An order checked against the tool that asked for it, with its name in plain French. */
export interface Order {
  readonly command: ToolCommand;
  readonly label: string;
}

/** The tool that projects an order without proposing it: a read tool, answered by the rules of the game. */
export const PROJECT_TOOL = "projeter";

/** What a tool gives: data to read, an order to propose to Stéphane, or why it was refused, in French. */
export type ToolRun =
  | { readonly kind: "data"; readonly data: unknown }
  | { readonly kind: "order"; readonly order: Order }
  | { readonly kind: "error"; readonly error: string };

export type Args = Readonly<Record<string, unknown>>;

/** What `projeter` gives: the order, MIRA's lines for the Minitel, and the day without it and with it. */
export interface ProjectionData {
  readonly order: string;
  readonly lines: readonly string[];
  readonly without: ReturnType<typeof projectionSummary>;
  readonly with: ReturnType<typeof projectionSummary>;
}

export type ProjectionRun =
  | { readonly kind: "data"; readonly data: ProjectionData }
  | { readonly kind: "error"; readonly error: string };

const MACHINE_NAMES: Readonly<Record<MachineId, string>> = {
  mule: "la mule",
  scout: "l'éclaireur",
  drone1: "le drone 1",
  drone2: "le drone 2",
};

const DEVICE_NAMES: Readonly<Record<DeviceId, string>> = {
  climate: "la climatisation",
  antenna: "l'antenne",
  monitors: "le mur d'écrans",
  droneCharger: "la recharge des drones",
  robotCharger: "la recharge des robots",
  lab: "le labo",
};

/** Commands of `envoyer_ordre` that take no other field. */
const SWITCHES: Readonly<Record<string, ToolCommand>> = {
  replier_panneaux: { type: "foldPanels", folded: true },
  deplier_panneaux: { type: "foldPanels", folded: false },
  freiner_eoliennes: { type: "brakeTurbines", braked: true },
  liberer_eoliennes: { type: "brakeTurbines", braked: false },
  demarrer_groupe: { type: "generator", on: true },
  arreter_groupe: { type: "generator", on: false },
};

/** Orders of `envoyer_ordre` that name a machine. */
const MACHINE_ORDERS: Readonly<Record<string, (machine: MachineId) => ToolCommand>> = {
  deployer: (machine) => ({ type: "deploy", machine, deployed: true }),
  rappeler: (machine) => ({ type: "deploy", machine, deployed: false }),
  reparer: (machine) => ({ type: "repair", machine }),
};

const tenth = (value: number): number => Math.round(value * 10) / 10;

function capital(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1);
}

function isArgs(value: unknown): value is Args {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

/** True when the arguments hold exactly these fields. */
function hasFields(args: Args, fields: readonly string[]): boolean {
  const keys = Object.keys(args);
  return keys.length === fields.length && fields.every((field) => keys.includes(field));
}

function isOneOf<T extends string>(values: readonly T[], value: unknown): value is T {
  return values.includes(value as T);
}

function isWhole(value: unknown, least: number, most: number): value is number {
  return Number.isInteger(value) && (value as number) >= least && (value as number) <= most;
}

/** The objective of the day, or `null` when the day has none. */
function todayObjective(state: MissionState) {
  return state.objectives.find((objective) => objective.day === state.day) ?? null;
}

/** `lire_etat_mission`: the camp, the explorer and the objective of the day. */
export function missionReport(state: MissionState) {
  const { energy, water, fuel, parts } = state.resources;
  const objective = todayObjective(state);
  return {
    day: state.day,
    minute: Math.floor(state.minute),
    time: formatClock(state.minute),
    outcome: state.outcome,
    resources: { energy: tenth(energy), water: tenth(water), fuel: tenth(fuel), parts },
    explorer: { hydration: Math.round(state.explorer.hydration), temperature: tenth(state.explorer.temperature) },
    camp: state.camp,
    standby: DEVICE_IDS.filter((id) => state.devices[id].standby),
    objective: objective && { label: objective.label, progress: tenth(objective.progress) },
  };
}

/** `lister_alertes`: the open crises with their options, then what is announced. */
export function alertsReport(state: MissionState) {
  return {
    crises: state.crises.map(({ id, kind, title, options, secondsLeft }) => ({
      id,
      kind,
      title,
      options: options.map(({ label, cost }) => ({ label, cost })),
      secondsLeft: Math.ceil(secondsLeft),
    })),
    forecasts: state.forecasts.map(({ kind, day, minute, probability }) => ({
      kind,
      day,
      minute: Math.floor(minute),
      probability: Math.round(probability * 100) / 100,
    })),
  };
}

/** `etat_robots`: every machine, docked or out. */
export function robotsReport(state: MissionState) {
  return {
    machines: MACHINE_IDS.map((id) => {
      const { label, battery, status, deployed, overheat } = state.machines[id];
      return { id, label, battery: Math.round(battery), status, deployed, overheat: Math.round(overheat) };
    }),
  };
}

const READS: Readonly<Record<string, (state: MissionState) => unknown>> = {
  lire_etat_mission: missionReport,
  lister_alertes: alertsReport,
  etat_robots: robotsReport,
  lire_vigilance: vitalReport,
};

/** The command of `envoyer_ordre`, or why its arguments do not make one. */
function sendOrder(args: Args): ToolCommand | string {
  const { ordre, machine, crise, option } = args;
  if (typeof ordre === "string" && Object.hasOwn(SWITCHES, ordre)) {
    return hasFields(args, ["ordre"]) ? SWITCHES[ordre] : `L'ordre ${ordre} ne prend aucun autre champ.`;
  }
  if (typeof ordre === "string" && Object.hasOwn(MACHINE_ORDERS, ordre)) {
    const valid = hasFields(args, ["ordre", "machine"]) && isOneOf(MACHINE_IDS, machine);
    return valid ? MACHINE_ORDERS[ordre](machine) : `L'ordre ${ordre} demande une machine : ${MACHINE_IDS.join(", ")}.`;
  }
  if (ordre === "choisir") {
    const valid = hasFields(args, ["ordre", "crise", "option"]) && isWhole(crise, 1, Infinity) && isWhole(option, 0, 2);
    return valid
      ? { type: "choose", crisis: crise, option }
      : "L'ordre choisir demande une crise (dès 1) et une option (0 à 2).";
  }
  return "Ordre inconnu.";
}

/** The command of `basculer_veille`, or why its arguments do not make one. */
function switchStandby(args: Args): ToolCommand | string {
  const { appareil, veille } = args;
  const valid = hasFields(args, ["appareil", "veille"]) && isOneOf(DEVICE_IDS, appareil) && typeof veille === "boolean";
  return valid
    ? { type: "standby", device: appareil, standby: veille }
    : `Il faut un appareil parmi ${DEVICE_IDS.join(", ")} et veille à true ou false.`;
}

const ACTIONS: Readonly<Record<string, (args: Args) => ToolCommand | string>> = {
  envoyer_ordre: sendOrder,
  basculer_veille: switchStandby,
};

type Of<T extends ToolCommand["type"]> = Extract<ToolCommand, { readonly type: T }>;
/** One function for each type of order, whatever the order. */
type ByType<R> = { readonly [T in ToolCommand["type"]]: (command: Of<T>, state: MissionState) => R };

function onType<R>(table: ByType<R>, command: ToolCommand, state: MissionState): R {
  return (table[command.type] as (command: ToolCommand, state: MissionState) => R)(command, state);
}

function repairRefusal({ machine }: Of<"repair">, state: MissionState): string | null {
  const { status, deployed } = state.machines[machine];
  const name = capital(MACHINE_NAMES[machine]);
  if (status === "ok") {
    return `${name} n'a rien à réparer.`;
  }
  if (deployed) {
    return `${name} doit être au camp pour être réparé.`;
  }
  return state.resources.parts < 1 ? "Plus aucune pièce de rechange." : null;
}

function deployRefusal({ machine, deployed }: Of<"deploy">, state: MissionState): string | null {
  const name = capital(MACHINE_NAMES[machine]);
  if (state.machines[machine].deployed === deployed) {
    return deployed ? `${name} est déjà dehors.` : `${name} est déjà au camp.`;
  }
  return deployed && state.machines[machine].status === "down" ? `${name} est en panne.` : null;
}

function generatorRefusal({ on }: Of<"generator">, state: MissionState): string | null {
  if (state.camp.generatorOn === on) {
    return on ? "Le groupe tourne déjà." : "Le groupe est déjà arrêté.";
  }
  return on && state.resources.fuel <= 0 ? "Plus de carburant pour le groupe." : null;
}

function choiceRefusal({ crisis, option }: Of<"choose">, state: MissionState): string | null {
  const open = state.crises.find(({ id }) => id === crisis);
  if (!open) {
    return `Aucune crise n° ${crisis} n'est ouverte.`;
  }
  return option < open.options.length ? null : `La crise n° ${crisis} n'a pas d'option ${option}.`;
}

function standbyRefusal({ device, standby }: Of<"standby">, state: MissionState): string | null {
  if (state.devices[device].standby !== standby) {
    return null;
  }
  return `${capital(DEVICE_NAMES[device])} est déjà ${standby ? "en veille" : "en marche"}.`;
}

const REFUSALS: ByType<string | null> = {
  standby: standbyRefusal,
  economy: ({ on }, state) => (state.modes.economy === on ? `Le mode économie est déjà ${on ? "en marche" : "arrêté"}.` : null),
  shelter: ({ on }, state) => {
    const { panelsFolded, turbinesBraked } = state.camp;
    return panelsFolded === on && turbinesBraked === on ? "Le camp est déjà dans cette position." : null;
  },
  foldPanels: ({ folded }, state) =>
    state.camp.panelsFolded === folded ? "Les panneaux sont déjà dans cette position." : null,
  brakeTurbines: ({ braked }, state) =>
    state.camp.turbinesBraked === braked ? "Les éoliennes sont déjà dans cette position." : null,
  generator: generatorRefusal,
  deploy: deployRefusal,
  repair: repairRefusal,
  choose: choiceRefusal,
  expedition: ({ site }, state) => {
    const refusal = planExpedition(state, site).refusal;
    return refusal ? `La mule ne peut pas partir : ${refusal.toLowerCase()}.` : null;
  },
};

/** Why the camp cannot carry out an order now, in French, or `null` when it can. */
export function orderRefusal(command: ToolCommand, state: MissionState): string | null {
  return state.outcome === "running" ? onType(REFUSALS, command, state) : "La mission est terminée.";
}

const LABELS: ByType<string> = {
  standby: ({ device, standby }) =>
    standby ? `Mettre ${DEVICE_NAMES[device]} en veille` : `Rallumer ${DEVICE_NAMES[device]}`,
  economy: ({ on }) => (on ? "Passer le camp en mode économie" : "Quitter le mode économie"),
  shelter: ({ on }) =>
    on ? "Mettre le camp à l'abri : panneaux repliés, éoliennes freinées" : "Remettre panneaux et éoliennes au travail",
  foldPanels: ({ folded }) => (folded ? "Replier les panneaux" : "Déplier les panneaux"),
  brakeTurbines: ({ braked }) => (braked ? "Freiner les éoliennes" : "Libérer les éoliennes"),
  generator: ({ on }) => (on ? "Démarrer le groupe électrogène" : "Arrêter le groupe électrogène"),
  deploy: ({ machine, deployed }) => `${deployed ? "Déployer" : "Rappeler"} ${MACHINE_NAMES[machine]}`,
  repair: ({ machine }) => `Réparer ${MACHINE_NAMES[machine]}`,
  choose: ({ crisis, option }, state) => {
    const chosen = state.crises.find(({ id }) => id === crisis)?.options[option];
    return `Crise n° ${crisis} : ${chosen?.label ?? `option ${option}`}`;
  },
  expedition: ({ site }) => `Envoyer la mule : ${SITES[site].name}`,
};

/** The order in plain French, as Stéphane reads it before he validates it. */
export function orderLabel(command: ToolCommand, state: MissionState): string {
  return onType(LABELS, command, state);
}

/**
 * `projeter`: what an order would change by tonight, without it and with it, and MIRA's lines for the Minitel. The
 * order takes the arguments of `basculer_veille` when it names an `appareil`, of `envoyer_ordre` otherwise.
 */
export function projectOrder(args: Args, state: MissionState): ProjectionRun {
  const command = Object.hasOwn(args, "appareil") ? switchStandby(args) : sendOrder(args);
  if (typeof command === "string") {
    return { kind: "error", error: command };
  }
  const refusal = orderRefusal(command, state);
  if (refusal) {
    return { kind: "error", error: refusal };
  }
  const label = orderLabel(command, state);
  const comparison = compare(state, command);
  return {
    kind: "data",
    data: {
      order: label,
      lines: comparisonLines(shout(label), comparison),
      without: projectionSummary(comparison.without),
      with: projectionSummary(comparison.with),
    },
  };
}

/**
 * Runs a tool on the mission as it stands. Nothing is trusted: an unknown tool, arguments of the wrong shape or an
 * order the camp cannot carry out now are refused with the reason. An action is never carried out here: it comes
 * back as an order for Stéphane to validate. A projection is data: it proposes nothing.
 */
export function runTool(tool: unknown, args: unknown, state: MissionState): ToolRun {
  const name = typeof tool === "string" ? tool : "";
  if (!isArgs(args)) {
    return { kind: "error", error: "Les arguments doivent être un objet." };
  }
  if (name === PROJECT_TOOL) {
    return projectOrder(args, state);
  }
  if (Object.hasOwn(READS, name)) {
    return hasFields(args, [])
      ? { kind: "data", data: READS[name](state) }
      : { kind: "error", error: `${name} ne prend aucun argument.` };
  }
  if (!Object.hasOwn(ACTIONS, name)) {
    return { kind: "error", error: "Outil inconnu." };
  }
  const command = ACTIONS[name](args);
  if (typeof command === "string") {
    return { kind: "error", error: command };
  }
  const refusal = orderRefusal(command, state);
  return refusal
    ? { kind: "error", error: refusal }
    : { kind: "order", order: { command, label: orderLabel(command, state) } };
}

/** Why the camp cannot hear the QG now, or `null` while the satellite link works: the antenna on, no storm. */
export function linkRefusal(state: MissionState): string | null {
  if (linkUp(state)) {
    return null;
  }
  return state.devices.antenna.standby
    ? "Liaison satellite coupée : antenne en veille."
    : "Liaison satellite coupée : tempête de sable.";
}

/** A tool called by the QG: only while the satellite link works, then as `runTool`. */
export function runHeadquartersTool(tool: unknown, args: unknown, state: MissionState): ToolRun {
  const refusal = linkRefusal(state);
  return refusal ? { kind: "error", error: refusal } : runTool(tool, args, state);
}
