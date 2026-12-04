import { ANALYSIS_MINUTES, CANYON_SITES, cartographyStage } from "../game/cartography";
import { type ExpeditionPlan, planExpedition, WATER_HAUL } from "../game/expedition";
import { SITES } from "../game/sites";
import { isFound } from "../game/territory";
import { workPace } from "../game/kit";
import { HEAT_LIMIT, OVERHEAT_DEGRADED } from "../game/machines";
import { WORK } from "../game/mission";
import { DUSK, type Outlook, type Projection, project } from "../game/projection";
import {
  type Crisis,
  type DeviceId,
  MACHINE_IDS,
  type MachineId,
  type MissionState,
  type Objective,
} from "../game/state";
import { CANYON_VIEWS, nextView, surveyDrone } from "../game/survey";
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
  /** The crisis it answers, or `null`. */
  readonly crisis: number | null;
  /** The orders to pick one of, each on a row of the Minitel, when it has several answers: `command` is the first. */
  readonly choices?: readonly SuggestedChoice[];
}

/** One answer to a suggestion that has several: a row to read, and the order it gives. */
export interface SuggestedChoice {
  readonly label: string;
  readonly command: ToolCommand;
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

/**
 * Orders that may spare the batteries, the cheapest first: the economy mode, which only keeps on standby what the
 * camp does not need, then the fuel.
 */
const SAVINGS: readonly ToolCommand[] = [
  { type: "economy", on: true },
  { type: "generator", on: true },
];

/** Minutes ahead under which a shedding is urgent. */
const SHEDDING_SOON = 180;

function todayObjective(state: MissionState): Objective | null {
  return state.objectives.find((objective) => objective.day === state.day && !objective.done) ?? null;
}

function canSave(state: MissionState, command: ToolCommand): boolean {
  if (command.type === "generator") {
    return !state.camp.generatorOn && state.resources.fuel > 0;
  }
  return !state.modes.economy;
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
  return command.type === "generator" ? "démarre le groupe électrogène" : "passe le camp en mode économie";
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
  return order(context, { id: `energy-${saving.command.type}`, priority, text, command: saving.command });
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
  if (!state.camp.panelsFolded && !state.camp.turbinesBraked) {
    return null;
  }
  const command: ToolCommand = { type: "shelter", on: false };
  const text = "Aucune tempête en vue et le camp est encore à l'abri : remets panneaux et éoliennes au travail.";
  return order(context, { id: "unshelter", priority: "useful", text, command });
};

// --- The objective of the day: always its next step while it is open.

/** Battery a machine needs to be worth sending out. */
const DRONE_READY = 50;
const ROBOT_READY = 40;
/** Battery points a docked drone and a docked robot take per mission minute on their charger. */
const DRONE_RECHARGE = 1;
const ROBOT_RECHARGE = 0.5;
/** Mission minutes ahead a robot sent out must stay out of the heat: it would be called back as soon as sent. */
const HEAT_AHEAD = 200;
/** Mission minutes between two times MIRA tries for the next cool moment. */
const SCAN_MINUTES = 5;

/** The next step of the objective when it is a gesture with no order, or a wait: said once, shown while it stands. */
function step(id: string, text: string, hint: string): Suggestion {
  return advice(`step-${id}`, "useful", text, hint);
}

/** Minute a battery reaches a charge at a pace, as a clock. */
function chargedAt(state: MissionState, battery: number, need: number, pace: number): string {
  return formatClock(Math.min(DUSK, state.minute + (need - battery) / pace));
}

/** When the work of an objective done by a worker at work ends, at the pace the kit allows, as a clock. */
function finishAt(state: MissionState, objective: Objective): string {
  const pace = workPace(state);
  const start = pace === 0 ? state.kit.leavesAt : state.minute;
  const minutes = ((1 - objective.progress) * WORK[objective.id]!.minutes) / (pace || 1);
  return formatClock(Math.min(DUSK, start + minutes));
}

/** How many photos of the canyon are taken, out of how many. */
function photoCount(state: MissionState): string {
  return `${state.survey.shots.length} photo(s) sur ${CANYON_VIEWS.length}`;
}

function flyingStep(state: MissionState): Suggestion {
  const drone = surveyDrone(state)!;
  // At the step of the photos, a view is always left to take.
  const next = nextView(state)!.label.toLowerCase();
  const text = `${capital(MACHINE_NAMES[drone.machine])} photographie le canyon : ${photoCount(state)}. Prochaine vue : ${next}.`;
  if (drone.autopilot) {
    return step(
      "survey-mira",
      text,
      "Je le pilote et je prends les photos. Ouvre la vue drone pour aller plus vite.",
    );
  }
  return step(
    "survey-hand",
    text,
    "Vue drone : vole à la balise orange, Z avance, la souris tourne, P prend la photo. Lâche le manche, je reprends.",
  );
}

/** The photos are with the QG: the antenna carries them, or must be switched back on. */
function analysisSuggestion(context: Context): Suggestion {
  const { state } = context;
  if (state.devices.antenna.standby) {
    const text = "Les photos du canyon attendent : elles partent au QG par l'antenne. Rallume-la.";
    const command: ToolCommand = { type: "standby", device: "antenna", standby: false };
    return order(context, { id: "objective-antenna", priority: "urgent", text, command });
  }
  const left = (1 - state.survey.analysis) * ANALYSIS_MINUTES;
  const text = `Le QG analyse les photos du canyon : ${percent(state.survey.analysis)}, carte reçue vers ${formatClock(Math.min(DUSK, state.minute + left))}.`;
  return step("survey-analysis", text, "Rien à faire : garde l'antenne allumée.");
}

/** Most trips MIRA offers at once: what reads at a glance on the Minitel. */
const MOST_TRIPS = 3;

/** True when the mule would come back from a trip damaged by the heat. */
const overheats = (plan: ExpeditionPlan): boolean => plan.hazards.some((hazard) => hazard.startsWith("CHALEUR"));

/** The trips of the mule to the sites of the canyon known: the ones it bears first, then the shortest. */
function canyonPlans(state: MissionState): ExpeditionPlan[] {
  return CANYON_SITES.filter((site) => isFound(state, site))
    .map((site) => planExpedition(state, site))
    .sort((one, other) => Number(overheats(one)) - Number(overheats(other)) || one.minutes - other.minutes);
}

/** A trip as a row of the Minitel: where to, how long out and back, what it brings and whether the heat harms it. */
function tripRow(plan: ExpeditionPlan): string {
  const site = SITES[plan.site];
  const water = site.effect === "water" ? `, +${WATER_HAUL} L eau` : "";
  return `${site.name.split(" ")[0]} : ${Math.round(plan.minutes)} min${water}${overheats(plan) ? ", chaud" : ""}`;
}

/**
 * The map of the canyon is in: MIRA asks where to send the mule, among the sites of the canyon it can reach now. A
 * trip marked hot brings it back damaged.
 */
function roverSuggestion(context: Context): Suggestion {
  const { state } = context;
  const later = "Je te dirai quand l'envoyer.";
  if (state.exploration.expedition) {
    return step("survey-rover-out", "La mule roule vers le canyon avec la carte du QG.", "Rien à faire : elle rentre seule.");
  }
  const plans = canyonPlans(state);
  const open = plans.filter((plan) => !plan.refusal).slice(0, MOST_TRIPS);
  const [first] = open;
  if (first) {
    const choices = open.map((plan) => ({ label: tripRow(plan), command: { type: "expedition", site: plan.site } as const }));
    const warning = open.some(overheats) ? " Chaud : elle rentre abîmée." : "";
    const text = `Carte du canyon reçue : où envoyer la mule ?${warning}`;
    const id = `objective-rover-${open.map(({ site }) => site).join("-")}`;
    return { ...order(context, { id, priority: "urgent", text, command: choices[0].command }), choices };
  }
  const why = plans.at(0)?.refusal?.toLowerCase() ?? "aucun site connu";
  return step("survey-rover-wait", `Carte du canyon reçue, mais la mule ne peut pas partir : ${why}.`, later);
}

function surveySuggestion(context: Context, objective: Objective): Suggestion {
  const { state } = context;
  const stage = cartographyStage(state);
  if (stage === "analysis") {
    return analysisSuggestion(context);
  }
  if (stage === "rover") {
    return roverSuggestion(context);
  }
  if (surveyDrone(state)) {
    return flyingStep(state);
  }
  if (state.storm) {
    const until = formatClock(state.storm.until);
    return step(
      "survey-storm",
      `Tempête : les drones restent au sol jusqu'à ${until}.`,
      "Je te dirai quand en relancer un.",
    );
  }
  const drones = (["drone1", "drone2"] as const)
    .filter((id) => state.machines[id].status !== "down")
    .sort((one, other) => state.machines[other].battery - state.machines[one].battery);
  const best = drones.at(0);
  if (!best) {
    return step(
      "survey-down",
      "Les deux drones sont en panne : les photos du canyon attendent.",
      "Répare-les au camp, une pièce chacun.",
    );
  }
  const { battery } = state.machines[best];
  if (battery >= DRONE_READY) {
    const name = MACHINE_NAMES[best];
    const text = `Carte du canyon : ${photoCount(state)}. Lance ${name} au pupitre, puis ouvre la vue drone.`;
    const command: ToolCommand = { type: "deploy", machine: best, deployed: true };
    const priority: Priority = objective.progress === 0 ? "urgent" : "useful";
    return order(context, { id: `objective-${best}`, priority, text, command });
  }
  if (state.devices.droneCharger.standby) {
    const command: ToolCommand = { type: "standby", device: "droneCharger", standby: false };
    const text = `Les drones sont vides et leur recharge est en veille : rallume-la pour finir les photos du canyon.`;
    return order(context, { id: "objective-droneCharger", priority: "urgent", text, command });
  }
  const at = chargedAt(state, battery, DRONE_READY, DRONE_RECHARGE);
  const text = `Les drones rechargent : ${MACHINE_NAMES[best]} à ${Math.round(battery)} %.`;
  return step("survey-charging", text, `Je te dirai de le relancer, vers ${at}.`);
}

function isCoolEnough(minute: number): boolean {
  const hot = (at: number): boolean => weatherAt(at).air > HEAT_LIMIT;
  return !hot(minute) && !hot(Math.min(minute + HEAT_AHEAD, DUSK));
}

/** The first minute a robot sent out would work long enough before the heat: the heat is over well before dusk. */
function coolFrom(state: MissionState): number {
  let minute = state.minute;
  while (minute < DUSK && !isCoolEnough(minute)) {
    minute += SCAN_MINUTES;
  }
  return minute;
}

/** Why the mule cannot go out yet, as a step to wait on, or `null` when it can. */
function muleWait(state: MissionState): Suggestion | null {
  const hint = "Je te dirai quand la sortir.";
  if (state.snake) {
    return step("mule-snake", `Serpent près du camp : la mule attend jusqu'à ${formatClock(state.snake.until)}.`, hint);
  }
  if (state.storm) {
    return step("mule-storm", `Tempête : la mule reste au camp jusqu'à ${formatClock(state.storm.until)}.`, hint);
  }
  const cool = coolFrom(state);
  return cool > state.minute
    ? step("mule-heat", `Trop chaud pour la mule jusqu'à ${formatClock(cool)} : elle s'abîmerait.`, hint)
    : null;
}

function muleSuggestion(context: Context, objective: Objective): Suggestion {
  const { state } = context;
  const mule = state.machines.mule;
  const done = percent(objective.progress);
  if (mule.status === "down") {
    return step(
      "mule-down",
      "La mule est en panne : l'objectif du jour attend sa réparation.",
      "Rentre-la et répare-la.",
    );
  }
  if (mule.deployed) {
    const text = `La mule travaille : ${done}, fini vers ${finishAt(state, objective)}.`;
    return step("mule-working", text, "Rien à faire : je te dirai quand la rentrer.");
  }
  const wait = muleWait(state);
  if (wait) {
    return wait;
  }
  if (mule.battery < ROBOT_READY) {
    const at = chargedAt(state, mule.battery, ROBOT_READY, ROBOT_RECHARGE);
    return step(
      "mule-charging",
      `La mule recharge : ${Math.round(mule.battery)} %.`,
      `Je te dirai de la sortir vers ${at}.`,
    );
  }
  const text = `Objectif du jour à ${done} : ${objective.label.toLowerCase()}. Sors la mule tant qu'il fait frais, je te dirai quand la rentrer.`;
  const command: ToolCommand = { type: "deploy", machine: "mule", deployed: true };
  return order(context, { id: "objective-mule", priority: "urgent", text, command });
}

function reportSuggestion(context: Context, objective: Objective): Suggestion {
  const { state } = context;
  const done = percent(objective.progress);
  if (state.devices.antenna.standby) {
    const text = `Objectif du jour à ${done} : le rapport part par l'antenne. Rallume-la.`;
    const command: ToolCommand = { type: "standby", device: "antenna", standby: false };
    return order(context, { id: "objective-antenna", priority: "urgent", text, command });
  }
  const text = `Le rapport part par l'antenne : ${done}, fini vers ${finishAt(state, objective)}.`;
  return step("report-sending", text, "Rien à faire : garde l'antenne allumée et de l'énergie.");
}

const OBJECTIVE_SUGGESTIONS: Readonly<Record<string, (context: Context, objective: Objective) => Suggestion>> = {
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

/** Mission minutes before an announced storm MIRA talks about it: about forty real seconds. */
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
/** Mission minutes after which it is worth a look again, with nothing announced before. */
const LOOK_AGAIN = 120;

/** The line once the work of the day is done and nothing calls for anything: what runs, and when to look again. */
function calm(state: MissionState): Suggestion {
  const out = MACHINE_IDS.filter((id) => state.machines[id].deployed).map((id) => MACHINE_NAMES[id]);
  const running = out.length > 0 ? `${out.join(", ")} dehors` : "toutes les machines au camp";
  const announced = state.forecasts.filter(({ day }) => day === state.day).map(({ minute }) => minute);
  // On the hour, so that the line holds still while the minutes go by.
  const next = Math.min(Math.ceil((state.minute + LOOK_AGAIN) / 60) * 60, ...announced);
  const look = next >= DUSK ? "Rien de prévu avant ce soir." : `Je surveille. Jette un œil vers ${formatClock(next)}.`;
  const text = `Objectif du jour atteint, rien d'urgent : ${running}.`;
  return advice(`calm-${state.day}-${Math.floor(state.minute / CALM_MINUTES)}`, "useful", text, look);
}

/**
 * What is worth doing now, the most pressing first: while the objective of the day is open, its next step always
 * comes, and only once it is done and nothing else calls, one calm line. Nothing while the mission is over. See the
 * rules above for what each side of the mission gives.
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
