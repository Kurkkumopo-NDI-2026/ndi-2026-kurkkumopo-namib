import { HEAT_LIMIT, OVERHEAT_DEGRADED } from "../game/machines";
import { DUSK, type Outlook, type Projection, project } from "../game/projection";
import { type Crisis, type DeviceId, type MachineId, type MissionState, type Objective } from "../game/state";
import { surveyDrone } from "../game/survey";
import { HOT_AIR, isCooled } from "../game/survival";
import { vigilanceLevel } from "../game/vigilance";
import { weatherAt, weatherOf } from "../game/weather";
import { formatClock } from "../view/hud";
import { effectLines } from "./projectionText";
import type { ToolCommand } from "./tools";

/**
 * What Stéphane should do now, computed from the rules of the game alone, with no model: each rule of a table looks at
 * one side of the mission and gives what is worth doing about it, with the order that does it when there is one and
 * what that order changes by dusk. It reads only what the player can know: the projections never reveal the draws of
 * the seed (see `game/projection.ts`).
 */

/** How much it matters: Stéphane's life or a crisis, then what breaks soon, then what helps. */
export type Priority = "vital" | "urgent" | "useful";

export interface Suggestion {
  /** The same for as long as the situation lasts, so that it is not said twice; a new situation has a new one. */
  readonly id: string;
  readonly priority: Priority;
  /** One or two short sentences in plain French: what is happening, and why act. */
  readonly text: string;
  /** The order that answers it, or `null` when it is a screen to open or a lever to pull. */
  readonly command: ToolCommand | null;
  /** What to do without an order, in plain French; empty with an order, or when there is nothing to do. */
  readonly hint: string;
  /** What the order changes by dusk, as on the panel of a proposal: empty without an order. */
  readonly effect: readonly string[];
  /** The crisis it answers, whose countdown the panel shows, or `null`. */
  readonly crisis: number | null;
}

/** The mission and the projection of the day as it goes, computed once for all the rules that need it. */
interface Context {
  readonly state: MissionState;
  readonly base: () => Projection;
}

type Rule = (context: Context) => Suggestion | null;

const RANKS: Readonly<Record<Priority, number>> = { vital: 0, urgent: 1, useful: 2 };

const MACHINE_NAMES: Readonly<Record<MachineId, string>> = {
  mule: "la mule",
  scout: "l'éclaireur",
  drone1: "le drone 1",
  drone2: "le drone 2",
};
const DEVICE_NAMES: Readonly<Record<DeviceId, string>> = {
  climate: "la clim",
  antenna: "l'antenne",
  monitors: "le mur d'écrans",
  droneCharger: "la recharge des drones",
  robotCharger: "la recharge des robots",
  lab: "le labo",
};

/** The pronoun of each machine, for "rappelle-la" or "rappelle-le". */
const PRONOUNS: Readonly<Record<MachineId, string>> = { mule: "la", scout: "le", drone1: "le", drone2: "le" };
/** A damaged machine, agreed with its name. */
const WORN: Readonly<Record<MachineId, string>> = { mule: "abîmée", scout: "abîmé", drone1: "abîmé", drone2: "abîmé" };

const decimal = (value: number): string => value.toFixed(1).replace(".", ",");
const percent = (share: number): string => `${Math.round(share * 100)} %`;
const capital = (text: string): string => text.charAt(0).toUpperCase() + text.slice(1);

/** What a rule says of an order it gives. */
interface Ordered {
  readonly id: string;
  readonly priority: Priority;
  readonly text: string;
  readonly command: ToolCommand;
}

/** A suggestion with an order: its effect by dusk against the day as it goes. */
function order(context: Context, fields: Ordered, crisis: number | null = null): Suggestion {
  const effect = effectLines({ without: context.base(), with: project(context.state, DUSK, fields.command) });
  return { ...fields, hint: "", effect, crisis };
}

/** A suggestion without an order: what to do, in words. */
function advice(id: string, priority: Priority, text: string, hint = ""): Suggestion {
  return { id, priority, text, command: null, hint, effect: [], crisis: null };
}

// --- An open crisis: the option with the best outcome by dusk.

/** What weighs in a choice, in order: Stéphane, then the machines, then the energy, then the work of the day. */
const CRITERIA: readonly { readonly of: (outlook: Outlook) => number; readonly margin: number }[] = [
  { of: (outlook) => (outlook.lost ? 1 : 0), margin: 0 },
  { of: (outlook) => outlook.temperature, margin: 0.5 },
  { of: brokenCount, margin: 0 },
  { of: (outlook) => (outlook.shedding ? 1 : 0), margin: 0 },
  { of: (outlook) => -outlook.energy, margin: 1 },
  { of: (outlook) => -(outlook.objective ?? 0), margin: 0.005 },
];

/** Machines broken down or at risk, and the panels at risk of the sand. */
function brokenCount({ machines, risk }: Outlook): number {
  const down = Object.values(machines).filter(({ status }) => status === "down").length;
  return down + risk.machines.length + (risk.panels ? 1 : 0);
}

/** True when an outlook is better than another on the first criterion where they differ by more than its margin. */
function isBetter(one: Outlook, other: Outlook): boolean {
  for (const { of, margin } of CRITERIA) {
    const gap = of(one) - of(other);
    if (Math.abs(gap) > margin) {
      return gap < 0;
    }
  }
  return false;
}

/** The option a crisis gets when nobody answers, as `runCountdown` takes it. */
function fallbackOption(state: MissionState, crisis: Crisis): number {
  return vigilanceLevel(state) === "alert" ? crisis.options.length - 1 : 0;
}

/** Each option of a crisis by dusk. */
function optionOutlooks(state: MissionState, crisis: Crisis): Outlook[] {
  return crisis.options.map((_, option) => project(state, DUSK, { type: "choose", crisis: crisis.id, option }).calm);
}

function bestOf(outlooks: readonly Outlook[]): number {
  let best = 0;
  outlooks.forEach((outlook, option) => {
    if (isBetter(outlook, outlooks[best])) {
      best = option;
    }
  });
  return best;
}

/**
 * The option MIRA advises for a crisis: the best outcome by dusk, Stéphane first, then the machines, the energy and
 * the work of the day; on a tie, the first one, the safest.
 */
export function recommendedOption(state: MissionState, crisis: Crisis): number {
  return bestOf(optionOutlooks(state, crisis));
}

function riskNames({ risk, machines }: Outlook): string[] {
  const down = (Object.keys(machines) as MachineId[]).filter((id) => machines[id].status === "down");
  const names = [...new Set([...down, ...risk.machines])].map((id) => MACHINE_NAMES[id]);
  return [...names, ...(risk.panels ? ["les panneaux"] : [])];
}

/** What the option taken without an answer costs more than the best one, in a few words, or `null` on that side. */
const FALLBACK_COSTS: readonly ((best: Outlook, fallback: Outlook) => string | null)[] = [
  (best, fallback) => (fallback.lost && !best.lost ? "tu ne tiens pas jusqu'au soir" : null),
  (best, fallback) =>
    fallback.temperature > best.temperature + 0.5 ? `ton corps monte à ${decimal(fallback.temperature)} °C` : null,
  (best, fallback) => {
    const exposed = riskNames(fallback).filter((name) => !riskNames(best).includes(name));
    return exposed.length > 0 ? `risque pour ${exposed.join(", ")}` : null;
  },
  (best, fallback) =>
    fallback.shedding && !best.shedding ? `délestage à ${formatClock(fallback.shedding.minute)}` : null,
  (best, fallback) =>
    fallback.energy < best.energy - 1
      ? `${decimal(fallback.energy)} kWh ce soir au lieu de ${decimal(best.energy)}`
      : null,
];

/** Why MIRA advises an option of a crisis over the one taken without an answer. */
export function crisisReason(best: Outlook, fallback: Outlook): string {
  if (!isBetter(best, fallback)) {
    return "À coût égal ce soir, c'est le plus sûr.";
  }
  const cost = FALLBACK_COSTS.map((of) => of(best, fallback)).find((text) => text !== null);
  const objective = `objectif ${percent(fallback.objective ?? 0)} au lieu de ${percent(best.objective ?? 0)}`;
  return `Sans réponse, ${cost ?? objective}.`;
}

const crisisRule: Rule = (context) => {
  const { state } = context;
  const crisis = state.crises.at(0);
  if (!crisis) {
    return null;
  }
  const outlooks = optionOutlooks(state, crisis);
  const best = bestOf(outlooks);
  const fallback = fallbackOption(state, crisis);
  const why =
    best === fallback ? "C'est aussi ce qui arrive sans réponse." : crisisReason(outlooks[best], outlooks[fallback]);
  const text = `${crisis.title} : choisis ${best + 1}, « ${crisis.options[best].label} ». ${why}`;
  const command: ToolCommand = { type: "choose", crisis: crisis.id, option: best };
  return order(context, { id: `crisis-${crisis.id}`, priority: "vital", text, command }, crisis.id);
};

/** What the panel shows of the countdown of a crisis: who acts once it runs out, and when; empty once it is closed. */
export function countdownText(state: MissionState, crisisId: number | null | undefined): string {
  const crisis = state.crises.find(({ id }) => id === crisisId);
  if (!crisis) {
    return "";
  }
  const seconds = Math.ceil(crisis.secondsLeft);
  if (vigilanceLevel(state) !== "alert") {
    return `MIRA agira dans ${seconds} s`;
  }
  return `Sans réponse dans ${seconds} s : « ${crisis.options.at(-1)!.label} »`;
}

// --- Stéphane: the heat of the cockpit.

/** Degrees of the body from which the heat is a matter of life. */
const FEVER = 38.5;

const coolingRule: Rule = (context) => {
  const { state } = context;
  const { air } = weatherOf(state);
  if (isCooled(state) || air <= HOT_AIR) {
    return null;
  }
  const { temperature } = state.explorer;
  const priority: Priority = temperature >= FEVER ? "vital" : "urgent";
  const heat = `Cockpit à ${air} °C sans clim : ton corps est à ${decimal(temperature)} °C.`;
  const climate = state.devices.climate;
  if (climate.standby && !state.shed.includes("climate")) {
    const command: ToolCommand = { type: "standby", device: "climate", standby: false };
    return order(context, { id: "cool-climate", priority, text: `${heat} Rallume la clim.`, command });
  }
  if (state.camp.generatorOn || state.resources.fuel <= 0) {
    return null;
  }
  const command: ToolCommand = { type: "generator", on: true };
  const text = `${heat} Les batteries ne la portent plus : démarre le groupe électrogène.`;
  return order(context, { id: "cool-generator", priority, text, command });
};

// --- The energy: shedding before dusk.

/** Orders that may spare the batteries, the cheapest first: devices nobody misses, then the fuel, then the chargers. */
const SAVINGS: readonly ToolCommand[] = [
  { type: "standby", device: "lab", standby: true },
  { type: "standby", device: "monitors", standby: true },
  { type: "generator", on: true },
  { type: "standby", device: "droneCharger", standby: true },
  { type: "standby", device: "robotCharger", standby: true },
];

/** What the work of each objective needs running in the camp, which MIRA does not offer to cut. */
const OBJECTIVE_DEVICES: Readonly<Record<string, DeviceId>> = {
  survey: "droneCharger",
  panels: "robotCharger",
  samples: "robotCharger",
  report: "antenna",
};

/** Minutes ahead under which a shedding is urgent. */
const SHEDDING_SOON = 180;

function todayObjective(state: MissionState): Objective | null {
  return state.objectives.find((objective) => objective.day === state.day && !objective.done) ?? null;
}

function canSave(state: MissionState, command: ToolCommand): boolean {
  if (command.type === "generator") {
    return !state.camp.generatorOn && state.resources.fuel > 0;
  }
  const { device } = command as Extract<ToolCommand, { type: "standby" }>;
  const objective = todayObjective(state);
  return !state.devices[device].standby && (objective === null || OBJECTIVE_DEVICES[objective.id] !== device);
}

/** The minute shedding starts at in an outlook, after dusk when there is none. */
const sheddingMinute = (outlook: Outlook): number => outlook.shedding?.minute ?? Infinity;

/** The saving that avoids the shedding, the cheapest first, or else the one that puts it off the most, if any. */
function bestSaving(state: MissionState, base: Outlook): { command: ToolCommand; outlook: Outlook } | null {
  let best: { command: ToolCommand; outlook: Outlook } | null = null;
  for (const command of SAVINGS.filter((saving) => canSave(state, saving))) {
    const outlook = project(state, DUSK, command).calm;
    if (sheddingMinute(outlook) > sheddingMinute(best?.outlook ?? base)) {
      best = { command, outlook };
    }
  }
  return best;
}

function savingText(command: ToolCommand): string {
  if (command.type === "generator") {
    return "démarre le groupe électrogène";
  }
  const { device } = command as Extract<ToolCommand, { type: "standby" }>;
  return `mets ${DEVICE_NAMES[device]} en veille`;
}

const energyRule: Rule = (context) => {
  const { state } = context;
  const { calm } = context.base();
  if (!calm.shedding) {
    return null;
  }
  const at = formatClock(calm.shedding.minute);
  const soon = calm.shedding.minute - state.minute <= SHEDDING_SOON;
  const priority: Priority = calm.lost ? "vital" : soon ? "urgent" : "useful";
  const saving = bestSaving(state, calm);
  if (!saving) {
    const first = DEVICE_NAMES[calm.shedding.devices[0]];
    return advice(
      "energy-none",
      priority,
      `Délestage prévu à ${at} : aucun ordre ne l'évite. Je couperai ${first} d'abord.`,
    );
  }
  const avoided = saving.outlook.shedding === null;
  const outcome = avoided ? "pour l'éviter" : `pour le repousser à ${formatClock(saving.outlook.shedding!.minute)}`;
  const text = `Batteries vides à ${at}, je devrai délester : ${savingText(saving.command)} ${outcome}.`;
  const kind = saving.command.type === "generator" ? "generator" : (saving.command as { device: string }).device;
  return order(context, { id: `energy-${kind}`, priority, text, command: saving.command });
};

/** The generator burns its fuel for nothing once the day holds without it. */
const generatorRule: Rule = (context) => {
  const { state } = context;
  if (!state.camp.generatorOn || !isCooled(state)) {
    return null;
  }
  const command: ToolCommand = { type: "generator", on: false };
  const without = project(state, DUSK, command).calm;
  if (without.shedding || without.lost) {
    return null;
  }
  const text = `Les batteries tiennent jusqu'au soir sans le groupe : arrête-le, garde le carburant.`;
  return order(context, { id: "generator-off", priority: "useful", text, command });
};

// --- The machines.

const ROBOTS: readonly MachineId[] = ["mule", "scout"];
/** Battery under which a robot out must come home: at 0 it breaks down where it stands. */
const ROBOT_LOW = 20;
/** Minutes of heat a robot out may take before MIRA calls it back, well before it is damaged. */
const HEAT_MARGIN = OVERHEAT_DEGRADED / 3;

function recall(context: Context, id: MachineId, priority: Priority, text: string): Suggestion {
  const command: ToolCommand = { type: "deploy", machine: id, deployed: false };
  return order(context, { id: `recall-${id}`, priority, text, command });
}

/** A machine out that will break down: no battery left, or the heat. */
const robotRule: Rule = (context) => {
  const { state } = context;
  const { air } = weatherOf(state);
  for (const id of ROBOTS) {
    const machine = state.machines[id];
    const name = MACHINE_NAMES[id];
    if (!machine.deployed || machine.status === "down") {
      continue;
    }
    if (machine.battery < ROBOT_LOW) {
      return recall(
        context,
        id,
        "urgent",
        `${capital(name)} n'a plus que ${Math.round(machine.battery)} % : rappelle-${PRONOUNS[id]} avant la panne.`,
      );
    }
    if (air > HEAT_LIMIT && machine.overheat >= HEAT_MARGIN) {
      const heat = `${air} °C dehors : ${name} surchauffe (${Math.round(machine.overheat)} min sur ${OVERHEAT_DEGRADED}).`;
      return recall(context, id, "urgent", `${heat} Rappelle-${PRONOUNS[id]} au camp.`);
    }
  }
  return null;
};

/** A machine broken down out there comes home; a damaged one at the camp gets a spare part. */
const repairRule: Rule = (context) => {
  const { state } = context;
  for (const id of Object.keys(state.machines) as MachineId[]) {
    const machine = state.machines[id];
    const name = MACHINE_NAMES[id];
    if (machine.status === "down" && machine.deployed) {
      return recall(
        context,
        id,
        "urgent",
        `${capital(name)} est en panne dehors : rappelle-${PRONOUNS[id]} pour ${PRONOUNS[id]} réparer.`,
      );
    }
    if (machine.status !== "ok" && !machine.deployed && state.resources.parts > 0) {
      const priority: Priority = machine.status === "down" ? "urgent" : "useful";
      const status = machine.status === "down" ? "en panne" : WORN[id];
      const text = `${capital(name)} est ${status} au camp : répare-${PRONOUNS[id]}, il reste ${state.resources.parts} pièce(s).`;
      const command: ToolCommand = { type: "repair", machine: id };
      return order(context, { id: `repair-${id}`, priority, text, command });
    }
  }
  return null;
};

/** Panels left folded or turbines left braked while no storm blows nor is announced: the camp produces less. */
const shelterRule: Rule = (context) => {
  const { state } = context;
  if (state.storm || state.forecasts.some(({ kind }) => kind === "sandstorm")) {
    return null;
  }
  if (state.camp.panelsFolded) {
    const command: ToolCommand = { type: "foldPanels", folded: false };
    const text = "Aucune tempête en vue et les panneaux sont repliés : déplie-les pour recharger.";
    return order(context, { id: "unfold", priority: "useful", text, command });
  }
  if (state.camp.turbinesBraked) {
    const command: ToolCommand = { type: "brakeTurbines", braked: false };
    const text = "Aucune tempête en vue et les éoliennes sont freinées : libère-les.";
    return order(context, { id: "release", priority: "useful", text, command });
  }
  return null;
};

// --- The objective of the day.

/** Battery a machine needs to be worth sending out. */
const DRONE_READY = 50;
const ROBOT_READY = 40;
/** Mission minutes ahead a robot sent out must stay out of the heat: it would be called back as soon as sent. */
const HEAT_AHEAD = 200;

function surveySuggestion(context: Context, objective: Objective): Suggestion | null {
  const { state } = context;
  if (surveyDrone(state) || state.storm) {
    return null;
  }
  const ready = (["drone1", "drone2"] as const)
    .filter((id) => state.machines[id].status !== "down" && state.machines[id].battery >= DRONE_READY)
    .sort((one, other) => state.machines[other].battery - state.machines[one].battery)
    .at(0);
  if (!ready) {
    return null;
  }
  const done = percent(objective.progress);
  const text = `La dune 7 est cartographiée à ${done} et aucun drone ne vole : lance ${MACHINE_NAMES[ready]}, je le piloterai si tu lâches le manche.`;
  const command: ToolCommand = { type: "deploy", machine: ready, deployed: true };
  const priority: Priority = objective.progress === 0 ? "urgent" : "useful";
  return order(context, { id: `objective-${ready}`, priority, text, command });
}

/** True while a robot sent out now would work long enough before the heat calls it back. */
function coolEnough(state: MissionState): boolean {
  const hot = (minute: number): boolean => weatherAt(minute).air > HEAT_LIMIT;
  return !hot(state.minute) && !hot(Math.min(state.minute + HEAT_AHEAD, DUSK));
}

function muleSuggestion(context: Context, objective: Objective): Suggestion | null {
  const { state } = context;
  const mule = state.machines.mule;
  if (mule.deployed || mule.status === "down" || state.snake || state.storm) {
    return null;
  }
  if (!coolEnough(state)) {
    return null;
  }
  if (mule.battery < ROBOT_READY) {
    return null;
  }
  const text = `Objectif du jour à ${percent(objective.progress)} : ${objective.label.toLowerCase()}. Sors la mule tant qu'il fait frais.`;
  const command: ToolCommand = { type: "deploy", machine: "mule", deployed: true };
  return order(context, { id: "objective-mule", priority: "urgent", text, command });
}

function reportSuggestion(context: Context, objective: Objective): Suggestion | null {
  const { state } = context;
  if (!state.devices.antenna.standby) {
    return null;
  }
  const text = `Objectif du jour à ${percent(objective.progress)} : le rapport part par l'antenne. Rallume-la.`;
  const command: ToolCommand = { type: "standby", device: "antenna", standby: false };
  return order(context, { id: "objective-antenna", priority: "urgent", text, command });
}

const OBJECTIVE_SUGGESTIONS: Readonly<Record<string, (context: Context, objective: Objective) => Suggestion | null>> = {
  survey: surveySuggestion,
  panels: muleSuggestion,
  samples: muleSuggestion,
  report: reportSuggestion,
};

const objectiveRule: Rule = (context) => {
  const objective = todayObjective(context.state);
  const suggestion = objective ? OBJECTIVE_SUGGESTIONS[objective.id] : undefined;
  return objective && suggestion ? suggestion(context, objective) : null;
};

// --- What is announced.

/** Mission minutes before an announced storm MIRA talks about it: about twenty real seconds. */
const FORECAST_AHEAD = 60;

const forecastRule: Rule = ({ state }) => {
  const storm = state.forecasts.find(
    ({ kind, day, minute }) => kind === "sandstorm" && day === state.day && minute - state.minute <= FORECAST_AHEAD,
  );
  if (!storm) {
    return null;
  }
  const text = `Tempête de sable prévue vers ${formatClock(storm.minute)} (${percent(storm.probability)}). Garde les panneaux ouverts d'ici là.`;
  return advice(
    `forecast-${storm.day}-${storm.minute}`,
    "useful",
    text,
    "À l'alerte, je te dirai quoi mettre à l'abri.",
  );
};

/** The rules, in the order their suggestions come for the same priority. */
const RULES: readonly Rule[] = [
  crisisRule,
  coolingRule,
  energyRule,
  robotRule,
  repairRule,
  objectiveRule,
  shelterRule,
  generatorRule,
  forecastRule,
];

/** Mission minutes a calm line stands for: one every four hours of the day at most. */
const CALM_MINUTES = 240;

function calm(state: MissionState): Suggestion {
  const today = state.objectives.find((objective) => objective.day === state.day);
  const status = !today || today.done ? "objectif du jour atteint" : `objectif du jour : ${percent(today.progress)}`;
  return advice(
    `calm-${state.day}-${Math.floor(state.minute / CALM_MINUTES)}`,
    "useful",
    `Rien d'urgent. ${capital(status)}.`,
  );
}

/**
 * What is worth doing now, the most pressing first, or one calm line when nothing is. Nothing while the mission is
 * over. See the rules above for what each side of the mission gives.
 */
export function suggest(state: MissionState): Suggestion[] {
  if (state.outcome !== "running") {
    return [];
  }
  let base: Projection | null = null;
  const context: Context = { state, base: () => (base ??= project(state)) };
  const found = RULES.map((rule) => rule(context)).filter((suggestion) => suggestion !== null);
  const ranked = found.sort((one, other) => RANKS[one.priority] - RANKS[other.priority]);
  // Two sides of the mission may call for the same order: it is said once, as the most pressing one.
  const orders = ranked.map(({ command }) => JSON.stringify(command));
  const unique = ranked.filter(({ command }, rank) => command === null || orders.indexOf(orders[rank]) === rank);
  return unique.length > 0 ? unique : [calm(state)];
}
