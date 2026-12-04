import { kitReport } from "../game/kit";
import { atWork, type Worker, WORK } from "../game/mission";
import { nightShedding, powerBalance } from "../game/power";
import { project, remembered } from "../game/projection";
import {
  type Crisis,
  type CrisisOption,
  type CrisisKind,
  DEVICE_IDS,
  type DecidedBy,
  type Decision,
  type DeviceId,
  ENERGY_CAPACITY,
  MACHINE_IDS,
  type MachineStatus,
  type MissionState,
  type Objective,
  RAID_DAYS,
  type VigilanceLevel,
} from "../game/state";
import { explorationLabel, recentDiscovery } from "../game/territory";
import { HEAT_STROKE, isCooled } from "../game/survival";
import { VIGILANCE_LABELS, vigilanceLevel, vigilanceScore } from "../game/vigilance";
import { optionCosts } from "../mira/projectionText";
import { recommendedOption } from "../mira/suggestions";
import { AMBER, BLUE, GREEN } from "../scene/palette";
import type { LiveScreen, ScreenLine, ScreenPage, Tone } from "../scene/screens";
import { objectiveGuide } from "./guide";
import { formatClock } from "./hud";

/** Characters across a tube, and lines between its title bar and its keys. */
export const PAGE_COLUMNS = 44;
export const PAGE_LINES = 11;
/** Under this hydration, in percent, Stéphane is getting thirsty. */
const LOW_HYDRATION = 50;
/** A degree short of a heat stroke: time to cool the cockpit. */
const FEVER = HEAT_STROKE - 1;

const KIND_NAMES: Readonly<Record<CrisisKind, string>> = { sandstorm: "Tempête de sable", kit: "Paquetage", snake: "Serpent" };
const STATUS_NAMES: Readonly<Record<MachineStatus, string>> = { ok: "OK", degraded: "Dégradé", down: "En panne" };
const STATUS_TONES: Readonly<Record<MachineStatus, Tone | null>> = { ok: null, degraded: "warning", down: "danger" };
const VIGILANCE_TONES: Readonly<Record<VigilanceLevel, Tone | null>> = { alert: null, tired: "warning", unresponsive: "danger" };

/** Texts already shouted: the live monitors rebuild the same lines on every frame. */
const shouted = new Map<string, string>();
/** Enough for every line of every tube; past it the cache starts over. */
const SHOUTED_MOST = 1024;

/** Upper case without accents: the tubes only know plain capitals. */
export function shout(text: string): string {
  let loud = shouted.get(text);
  if (loud === undefined) {
    loud = text
      .normalize("NFD")
      .replaceAll(/\p{M}/gu, "")
      .toUpperCase();
    if (shouted.size >= SHOUTED_MOST) {
      shouted.clear();
    }
    shouted.set(text, loud);
  }
  return loud;
}

/** Cuts a line that would run off the tube after its last whole word, and ends it with a dot. */
export function clip(text: string, width = PAGE_COLUMNS): string {
  if (text.length <= width) {
    return text;
  }
  const space = text.lastIndexOf(" ", width - 1);
  let end = space > 0 ? space : width - 1;
  while (end > 0 && " ,;:".includes(text[end - 1])) {
    end -= 1;
  }
  return `${text.slice(0, end)}.`;
}

/** Breaks a text at spaces into at most some lines; the last one is cut if the text goes on. */
export function wrap(text: string, width: number, most: number): string[] {
  const lines: string[] = [];
  let rest = text;
  while (rest.length > width && lines.length < most - 1) {
    const space = rest.lastIndexOf(" ", width);
    const cut = space > 0 ? space : width;
    lines.push(rest.slice(0, cut));
    rest = rest.slice(cut).trimStart();
  }
  return [...lines, clip(rest, width)];
}

/** A gauge drawn with characters, filled by a share from 0 to 1. */
export function bar(share: number, width: number): string {
  const filled = Math.round(Math.min(1, Math.max(0, share)) * width);
  return `[${"#".repeat(filled)}${".".repeat(width - filled)}]`;
}

function toned(text: string, tone: Tone | null): ScreenLine {
  return tone ? { text, tone } : text;
}

function flag(on: boolean, text: string, tone: Tone): ScreenLine[] {
  return on ? [{ text, tone }] : [];
}

function toneAll(lines: readonly string[], tone: Tone): ScreenLine[] {
  return lines.map((text) => ({ text, tone }));
}

function row(label: string, value: string): string {
  return `${label.padEnd(22)}${value}`;
}

const percent = (value: number): string => `${Math.round(value)} %`;
const tenths = (value: number): string => value.toFixed(1);
const watts = (value: number): string => `${Math.round(value)} W`.padStart(7);

/** A page that fits the tube: no more lines than it holds, every line shouted and cut to its width. */
function page(title: string, ink: string, lines: readonly ScreenLine[], keys = ""): ScreenPage {
  const fit = (line: ScreenLine): ScreenLine =>
    typeof line === "string" ? clip(shout(line)) : { ...line, text: clip(shout(line.text)) };
  return { title: clip(shout(title)), ink, lines: lines.slice(0, PAGE_LINES).map(fit), keys: clip(shout(keys)) };
}

function deviceNames(state: MissionState, ids: readonly DeviceId[]): string {
  return ids.map((id) => state.devices[id].label).join(", ");
}

function workerNeed(state: MissionState, worker: Worker): string {
  return worker === "antenna" ? "antenne en marche" : `${state.machines[worker].label} dehors`;
}

/** Where the objective of the day stands, and what it needs to move on. */
function todayLines(state: MissionState, objective: Objective): ScreenLine[] {
  if (objective.done) {
    return ["Objectif du jour atteint"];
  }
  const progress = `Objectif du jour  ${Math.floor(objective.progress * 100)} %  ${bar(objective.progress, 14)}`;
  if (objective.id === "survey") {
    const guide = objectiveGuide(state);
    const now = guide.steps.flatMap((step, rank) =>
      step.state === "now"
        ? [`Étape ${rank + 1} / ${guide.steps.length} : ${step.label}`, ...wrap(step.how, PAGE_COLUMNS, 2)]
        : [],
    );
    return [progress, ...now];
  }
  const work = WORK[objective.id];
  if (!work) {
    return [progress];
  }
  const moving = work.workers.some((worker) => atWork(state, worker));
  return [
    progress,
    `Il faut : ${work.workers.map((worker) => workerNeed(state, worker)).join(" ou ")}`,
    toned(moving ? "En cours" : "À l'arrêt", moving ? null : "warning"),
  ];
}

/**
 * Check-list: the day of the raid, the check of the kit, the four objectives, the exploration of the territory, and
 * what the objective of the day needs.
 */
export function checklistPage(state: MissionState): ScreenPage {
  const today = state.objectives.find((objective) => objective.day === state.day);
  const kit = kitReport(state);
  return page("Check-list  objectifs du raid", GREEN, [
    `Jour ${state.day} / ${RAID_DAYS} · tiens jusqu'au soir`,
    toned(clip(kit.text), kit.faulty ? "warning" : null),
    ...state.objectives.map((objective) => `${objective.done ? "[X]" : "[ ]"} J${objective.day} ${objective.label}`),
    explorationLabel(state),
    "",
    ...(today ? todayLines(state, today) : []),
  ]);
}

/** Metrics: how Stéphane is doing, his vigilance, what the camp has in store, and the energy in its batteries. */
export function metricsPage(state: MissionState): ScreenPage {
  const { explorer, resources } = state;
  const cooled = isCooled(state);
  const hot = explorer.temperature >= FEVER;
  const stored = `${tenths(resources.energy)} / ${tenths(ENERGY_CAPACITY)} kWh`;
  const level = vigilanceLevel(state);
  const vigilance = `${percent(vigilanceScore(state))} ${VIGILANCE_LABELS[level]}`;
  return page("Cockpit  Stéphane et réserves", GREEN, [
    "Stéphane",
    toned(row("  Hydratation", percent(explorer.hydration)), explorer.hydration < LOW_HYDRATION ? "warning" : null),
    toned(row("  Temp. corporelle", `${tenths(explorer.temperature)} C`), hot ? "danger" : null),
    toned(row("  Cockpit", cooled ? "Climatisé" : "Non climatisé"), cooled ? null : "warning"),
    toned(row("  Vigilance", vigilance), VIGILANCE_TONES[level]),
    "Réserves",
    row("  Eau", `${tenths(resources.water)} L`),
    row("  Carburant", `${tenths(resources.fuel)} L`),
    row("  Pièces de rechange", String(resources.parts)),
    toned(row("  Énergie", stored), resources.energy > 0 ? null : "danger"),
    `  ${bar(resources.energy / ENERGY_CAPACITY, 30)} ${percent((resources.energy / ENERGY_CAPACITY) * 100)}`,
  ]);
}

/** The projected cost of each option of the first crisis, and the one MIRA advises, remembered while it is open. */
const firstCrisisCosts = remembered((state) => optionCosts(state, state.crises[0]));
const firstCrisisAdvice = remembered((state) => recommendedOption(state, state.crises[0]));

/**
 * An option of a crisis by its number, in the lines it may take: its label on up to two lines, its projected cost by
 * tonight on one, then its cost in words in what is left.
 */
function optionLines(option: CrisisOption, number: string, room: number, projected: string): string[] {
  const label = wrap(option.label, PAGE_COLUMNS - 2, Math.min(2, room - 1));
  const left = room - label.length - 1;
  const cost = left > 0 ? wrap(option.cost, PAGE_COLUMNS - 4, left) : [];
  return [
    ...label.map((text, line) => `${line ? " " : number} ${text}`),
    `  > ${projected}`,
    ...cost.map((text, line) => `  ${line ? " " : "="} ${text}`),
  ];
}

/**
 * An open crisis fills the Alerts page: its countdown and the option MIRA advises, then its options by number with
 * their cost, projected by tonight after a ">" as the keys line tells, the advised one marked.
 */
function crisisPage(state: MissionState, crisis: Crisis): ScreenPage {
  const numbers = crisis.options.map((_, index) => String(index + 1));
  const waiting = flag(state.crises.length > 1, "Une autre crise attend", "danger");
  const room = Math.floor((PAGE_LINES - 1 - waiting.length) / crisis.options.length);
  const advised = firstCrisisAdvice(state);
  const costs = firstCrisisCosts(state).map((cost, index) => (index === advised ? `CONSEIL MIRA : ${cost}` : cost));
  const countdown = `Décision dans ${Math.ceil(crisis.secondsLeft)} s, conseil MIRA : ${numbers[advised]}`;
  return page(
    `Crise  ${crisis.title}`,
    AMBER,
    [
      { text: countdown, tone: "danger" },
      ...crisis.options.flatMap((option, index) => optionLines(option, numbers[index], room, costs[index])),
      ...waiting,
    ],
    `Touche ${numbers.slice(0, -1).join(", ")} ou ${numbers.at(-1)} pour choisir  > ce soir`,
  );
}

/** What the player should know of while no crisis is open, the worst in red. */
function warnings(state: MissionState): ScreenLine[] {
  const { camp, storm, snake } = state;
  const calm = storm === null && state.forecasts.length === 0;
  const found = recentDiscovery(state);
  return [
    ...(found ? [`Découverte : ${found.name}`] : []),
    ...(snake ? toneAll([`Serpent près du camp jusqu'à ${formatClock(snake.until)}`], "warning") : []),
    ...flag(kitReport(state).faulty, clip(kitReport(state).text), "warning"),
    ...state.forecasts.map(({ kind, minute, probability }): ScreenLine => ({
      text: `Prévu ${formatClock(minute)} ${KIND_NAMES[kind]}  fiable ${percent(probability * 100)}`,
      tone: "warning",
    })),
    ...(storm ? toneAll([`Tempête en cours jusqu'à ${formatClock(storm.until)}`], "danger") : []),
    ...(state.shed.length > 0
      ? toneAll(wrap(`MIRA a coupé : ${deviceNames(state, state.shed)}`, PAGE_COLUMNS, 2), "warning")
      : []),
    ...MACHINE_IDS.filter((id) => state.machines[id].status !== "ok").map((id) => {
      const { label, status } = state.machines[id];
      return toned(`${label} : ${STATUS_NAMES[status]}`, STATUS_TONES[status]);
    }),
    ...flag(camp.turbinesBroken, "Éoliennes cassées", "danger"),
    ...flag(camp.panelsSanded, "Panneaux ensablés", "warning"),
    ...flag(camp.panelsFolded && calm, "Panneaux repliés sans tempête", "warning"),
    ...flag(camp.turbinesBraked && calm, "Éoliennes freinées sans tempête", "warning"),
  ];
}

/** How a crisis was closed, by whom. */
const DECIDERS: Readonly<Record<DecidedBy, string>> = {
  explorer: "Tu as choisi",
  timeout: "Sans réponse, option",
  mira: "MIRA a choisi",
};
/** Why the option was taken when Stéphane did not take it. */
const UNANSWERED: Readonly<Record<DecidedBy, string>> = {
  explorer: "",
  timeout: "Pas de réponse : l'option par défaut.",
  mira: "Tu ne répondais plus : la plus sûre.",
};

/** A crisis closed: when and what, then what was taken, then why and what it costs when Stéphane did not answer. */
function decisionLines({ minute, title, by, option, label, cost }: Decision): ScreenLine[] {
  const tone = by === "explorer" ? null : "warning";
  return [
    toned(clip(`${formatClock(minute)} ${title}`), tone),
    clip(`  ${DECIDERS[by]} ${option + 1} : ${label}`),
    ...(by === "explorer"
      ? []
      : [`  ${UNANSWERED[by]}`, ...wrap(`= ${cost}`, PAGE_COLUMNS - 2, 2).map((line) => `  ${line}`)]),
  ];
}

/** The crises of the day closed, the last first, as many as fit in `room` lines; the last one always. */
function historyLines(state: MissionState, room: number): ScreenLine[] {
  const today = state.decisions.filter(({ day }) => day === state.day).reverse();
  const lines: ScreenLine[] = [];
  for (const decision of today) {
    const more = decisionLines(decision);
    if (lines.length > 0 && lines.length + more.length > room) {
      break;
    }
    lines.push(...more);
  }
  return lines;
}

/**
 * Alerts: the open crisis if there is one, or else the crises of the day closed, the last first, then the forecasts
 * and the standing warnings.
 */
export function alertsPage(state: MissionState): ScreenPage {
  const crisis = state.crises.at(0);
  if (crisis) {
    return crisisPage(state, crisis);
  }
  const standing = warnings(state);
  const lines = [...historyLines(state, PAGE_LINES - standing.length), ...standing];
  return page("Alertes", GREEN, lines.length > 0 ? lines : ["Rien à signaler"]);
}

/** Machines: battery, place and condition of each one, and the parts to repair them. */
export function machinesPage(state: MissionState): ScreenPage {
  return page("Machines", BLUE, [
    "Machine          Batt.  Position  État",
    "",
    ...MACHINE_IDS.map((id) => {
      const { label, battery, deployed, status } = state.machines[id];
      const place = deployed ? "Dehors" : "Au camp";
      const columns = [clip(label, 16).padEnd(16), percent(battery).padStart(5), "", place.padEnd(9), STATUS_NAMES[status]];
      return toned(columns.join(" "), STATUS_TONES[status]);
    }),
    "",
    row("Pièces de rechange", String(state.resources.parts)),
  ]);
}

/**
 * Energy: production by source, consumption, the balance, where it is heading tonight, the devices on standby and
 * what the night would cut.
 */
/** Smallest dip under tonight's energy, in kWh, worth telling as a low point. */
const LOW_DIP = 0.05;
/** Where the energy is heading tonight if nothing changes, remembered for a few minutes of mission. */
const tonight = remembered((state) => project(state).calm);

function projectionLine(state: MissionState): ScreenLine {
  const { energy, low, minute, shedding } = tonight(state);
  const dips = low.minute < minute && low.energy < energy - LOW_DIP;
  const lowest = dips ? ` bas ${tenths(low.energy)} à ${formatClock(low.minute)}` : "";
  return toned(`Projection ce soir ${tenths(energy)} kWh${lowest}`, shedding ? "warning" : null);
}

export function energyPage(state: MissionState): ScreenPage {
  const power = powerBalance(state);
  const standby = DEVICE_IDS.filter((id) => state.devices[id].standby);
  const night = nightShedding(state);
  const sign = power.net >= 0 ? "+" : "";
  return page("Énergie  bilan du camp", BLUE, [
    row("Solaire", watts(power.solar)),
    row("Éolien", watts(power.wind)),
    row("Groupe", watts(power.generator)),
    row("Production", watts(power.production)),
    row("Consommation", watts(power.consumption)),
    toned(row("Bilan", `${sign}${Math.round(power.net)} W`.padStart(7)), power.net < 0 ? "warning" : null),
    projectionLine(state),
    ...wrap(`En veille : ${deviceNames(state, standby) || "aucun"}`, PAGE_COLUMNS, 2),
    ...(night.length > 0
      ? toneAll(wrap(`Cette nuit, MIRA couperait : ${deviceNames(state, night)}`, PAGE_COLUMNS, 2), "warning")
      : ["Cette nuit : assez d'énergie"]),
  ]);
}

/** The page each live monitor shows for the mission as it stands. */
export const LIVE_PAGES: Readonly<Record<LiveScreen, (state: MissionState) => ScreenPage>> = {
  Screen_Checklist: checklistPage,
  Screen_Metrics: metricsPage,
  Screen_Alerts: alertsPage,
  Screen_Aux_1: machinesPage,
  Screen_Aux_2: energyPage,
};
