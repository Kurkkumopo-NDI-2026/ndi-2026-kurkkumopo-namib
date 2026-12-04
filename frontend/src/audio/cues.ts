import type { Command } from "../game/commands";
import { DRONE_RETURN_BATTERY } from "../game/machines";
import { type Crisis, type CrisisKind, MACHINE_IDS, type MissionState } from "../game/state";
import { vigilanceLevel } from "../game/vigilance";
import type { Typing } from "../mira/conversation";
import { cameraOfKey } from "../view/feed";
import type { FocusTarget } from "../view/focus";
import type { NightfallPhase } from "../view/nightfall";
import type { CueId } from "./recipes";

/** The crisis waiting for Stéphane, as the page sees it. */
export interface Alert {
  readonly crisis: number;
  readonly kind: CrisisKind;
  /** He has looked at it, on the Minitel or on the Alerts screen. */
  readonly acknowledged: boolean;
  readonly secondsLeft: number;
}

/** What the cues compare from one frame to the next. */
export interface Moment {
  readonly mission: MissionState;
  readonly focused: FocusTarget;
  readonly paused: boolean;
  /** An order proposed by MIRA or the QG is shown. */
  readonly proposal: boolean;
  readonly minitel: Typing;
  /** An order was carried out since the last frame. */
  readonly ordered: boolean;
  readonly alert: Alert | null;
  /** Where the black screen of the evening stands, "day" outside of it. */
  readonly evening: NightfallPhase;
  /** Characters of MIRA's recap of the day typed so far on that black screen. */
  readonly recapTyped: number;
}

/** One rule: the cues a change from one moment to the next raises. */
type Rule = (before: Moment, after: Moment) => readonly CueId[];

/** Seconds of a countdown that tick, and the last ones that tick twice as fast. */
export const TICK_FROM = 10;
export const FAST_TICK_FROM = 5;

function when(raised: boolean, cue: CueId): readonly CueId[] {
  return raised ? [cue] : [];
}

/** The cue of a flag that went from off to on, and of one that went back. */
function flip(was: boolean, is: boolean, on: CueId, off: CueId): readonly CueId[] {
  if (was === is) {
    return [];
  }
  return [is ? on : off];
}

const pauseRule: Rule = (before, after) => flip(before.paused, after.paused, "pause", "resume");

const screenRule: Rule = (before, after) => {
  if (before.focused === after.focused) {
    return [];
  }
  return [after.focused === null ? "screenClose" : "screenOpen"];
};

const miraKeyRule: Rule = (before, after) =>
  when(after.minitel.typed > before.minitel.typed || after.recapTyped > before.recapTyped, "miraKey");
const modemRule: Rule = (before, after) => when(!before.minitel.busy && after.minitel.busy, "modem");
const thinkingRule: Rule = (before, after) => when(!before.minitel.waiting && after.minitel.waiting, "thinking");
const presenceRule: Rule = (before, after) => when(!before.minitel.checking && after.minitel.checking, "presence");

/** A proposal shown, then answered: accepted when an order went through as it closed, refused otherwise. */
const proposalRule: Rule = (before, after) => {
  if (before.proposal === after.proposal) {
    return [];
  }
  if (after.proposal) {
    return ["proposal"];
  }
  return [after.ordered ? "accept" : "refuse"];
};

const ALARMS = { sandstorm: "alarmSandstorm", snake: "alarmSnake", kit: "alarmKit" } as const;

function missing(crises: readonly Crisis[], others: readonly Crisis[]): readonly Crisis[] {
  return crises.filter(({ id }) => !others.some((other) => other.id === id));
}

const alarmRule: Rule = (before, after) =>
  missing(after.mission.crises, before.mission.crises).map(({ kind }) => ALARMS[kind]);

/** A crisis closed by Stéphane in time chimes; one left to run out, or taken over by MIRA, fails. */
const closeRule: Rule = (before, after) =>
  missing(before.mission.crises, after.mission.crises).map(({ id }) => {
    const { takeover, reactions } = after.mission.vigilance;
    const last = reactions.at(-1);
    const answered = takeover?.crisis !== id && last !== undefined && last.seconds < last.allowed;
    return answered ? "resolved" : "failed";
  });

/**
 * The countdown of the oldest crisis ticks through its last seconds, twice a second at the very end, once Stéphane
 * looked at it: before, the alarm itself hurries instead.
 */
const tickRule: Rule = (before, after) => {
  const now = after.mission.crises[0];
  const was = before.mission.crises.find(({ id }) => id === now?.id);
  if (!now || !was || now.secondsLeft > TICK_FROM || after.alert?.acknowledged === false) {
    return [];
  }
  const step = now.secondsLeft <= FAST_TICK_FROM ? 0.5 : 1;
  return when(Math.ceil(was.secondsLeft / step) !== Math.ceil(now.secondsLeft / step), "tick");
};

const forecastRule: Rule = (before, after) => {
  const known = new Set(before.mission.forecasts.map(({ kind, day, minute }) => `${kind} ${day} ${minute}`));
  return when(
    after.mission.forecasts.some(({ kind, day, minute }) => !known.has(`${kind} ${day} ${minute}`)),
    "forecast",
  );
};

const machineRule: Rule = (before, after) =>
  MACHINE_IDS.flatMap((id) => {
    const was = before.mission.machines[id];
    const is = after.mission.machines[id];
    return [
      ...flip(was.deployed, is.deployed, "launch", "dock"),
      ...when(was.battery >= DRONE_RETURN_BATTERY && is.battery < DRONE_RETURN_BATTERY, "lowBattery"),
      ...when(was.status !== "down" && is.status === "down", "breakdown"),
      ...when(was.status === "ok" && is.status === "degraded", "lamp"),
    ];
  });

const mapRule: Rule = (before, after) =>
  when(after.mission.survey.mapped.length > before.mission.survey.mapped.length, "mapBlip");

const objectiveRule: Rule = (before, after) =>
  when(
    after.mission.objectives.some(({ id, done }) => done && !before.mission.objectives.find((o) => o.id === id)?.done),
    "fanfare",
  );

/** MIRA in charge: once the explorer is no longer alert, or once she flies the drone by herself. */
function miraInCharge(mission: MissionState): boolean {
  return vigilanceLevel(mission) !== "alert" || mission.survey.autopilot?.mode === "mira";
}

const handoverRule: Rule = (before, after) =>
  flip(miraInCharge(before.mission), miraInCharge(after.mission), "handover", "takeBack");

/** The end of a day: dusk as the picture starts fading to black, dawn as the title of the new day gives way. */
const dayRule: Rule = (before, after) => [
  ...when(before.evening === "day" && after.evening !== "day", "dusk"),
  ...when(before.evening === "title" && after.evening !== "title", "dawn"),
];

const outcomeRule: Rule = (before, after) => {
  if (before.mission.outcome !== "running" || after.mission.outcome === "running") {
    return [];
  }
  return [after.mission.outcome];
};

/** Rules about the page around the mission: they always apply. */
const PAGE_RULES: readonly Rule[] = [pauseRule, screenRule, miraKeyRule, modemRule, thinkingRule, presenceRule, proposalRule];
/** Rules about the mission itself: none apply across a restart, which is no event of the mission. */
const MISSION_RULES: readonly Rule[] = [
  alarmRule,
  closeRule,
  tickRule,
  forecastRule,
  machineRule,
  mapRule,
  objectiveRule,
  handoverRule,
  dayRule,
  outcomeRule,
];

/** A mission started again, rather than one that went on. */
function restarted(before: Moment, after: Moment): boolean {
  return after.mission.crisesOpened < before.mission.crisesOpened || after.mission.day < before.mission.day;
}

/** The short sounds raised by the change from one frame to the next. */
export function cues(before: Moment, after: Moment): CueId[] {
  const rules = restarted(before, after) ? PAGE_RULES : [...PAGE_RULES, ...MISSION_RULES];
  return rules.flatMap((rule) => rule(before, after));
}

/** Seconds of play between two alarms of a crisis no one looked at, then in its last seconds, then once looked at. */
export const ALARM_EVERY = 2.5;
export const HURRIED_ALARM_EVERY = 1.25;
export const REMINDER_EVERY = 8;

const BEEPS: Readonly<Record<CrisisKind, CueId>> = { sandstorm: "beepSandstorm", snake: "beepSnake", kit: "beepKit" };

/**
 * The sound a crisis waiting repeats, and how often: its alarm until Stéphane looks at it, faster in the last seconds
 * of its countdown, then a soft reminder until he decides.
 */
export function alarmPace(alert: Alert): { readonly cue: CueId; readonly every: number } {
  if (alert.acknowledged) {
    return { cue: "reminder", every: REMINDER_EVERY };
  }
  return { cue: BEEPS[alert.kind], every: alert.secondsLeft <= TICK_FROM ? HURRIED_ALARM_EVERY : ALARM_EVERY };
}

/** The sound of each switchboard order, by the control it works. Other orders make no sound of their own. */
const CONTROL_CUES: Readonly<Partial<Record<Command["type"], CueId>>> = {
  standby: "switch",
  economy: "lever",
  foldPanels: "lever",
  brakeTurbines: "lever",
  shelter: "lever",
  generator: "lever",
  deploy: "button",
  repair: "button",
};

/** True when an order changed nothing it was meant to: the mission is over, or a machine refused it. */
export function isRefused(command: Command, before: MissionState, after: MissionState): boolean {
  const onMachine = command.type === "deploy" || command.type === "repair";
  return after === before || (onMachine && after.machines === before.machines);
}

/** The sound of an order: its control, or the buzz of a refusal. */
export function orderCue(command: Command, before: MissionState, after: MissionState): CueId | null {
  const cue = CONTROL_CUES[command.type];
  if (!cue) {
    return null;
  }
  return isRefused(command, before, after) ? "refusal" : cue;
}

/** The sound of a key a screen took: the Minitel types, the drone screen turns its camera or its vision mode. */
export function keyCue(focused: FocusTarget, key: string, code: string): CueId | null {
  if (focused === "Screen_Minitel") {
    return "playerKey";
  }
  const servo = focused === "Screen_Drone" && (code === "KeyV" || cameraOfKey(key, code) !== null);
  return servo ? "servo" : null;
}
