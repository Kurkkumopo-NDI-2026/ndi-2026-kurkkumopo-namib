import { DAY_SECONDS, type MissionState, type Reaction, type Takeover, type VigilanceLevel } from "./state";
import { BODY_TEMPERATURE, HEAT_STROKE, isCooled } from "./survival";

/** Crises remembered to judge how promptly the explorer reacts: the last three. */
export const REACTIONS_KEPT = 3;

/**
 * The score of vigilance starts at 100 and loses points for each sign of fatigue:
 * - a slow reaction: nothing while the crisis is closed within PROMPT_SHARE of its time
 *   (9 s of 30), up to REACTION_WEIGHT for a countdown that runs out, averaged over the
 *   last reactions. Answering with 3 s left already costs 43 points;
 * - inactivity: nothing for IDLE_GRACE seconds without an order, a third of a day of the game,
 *   then up to IDLE_WEIGHT after IDLE_FULL seconds, a little more than a day; both follow the
 *   length of the day, as the orders to give come no more often than its events;
 * - the body: up to THIRST_WEIGHT as hydration falls from THIRST_START to 0, and up to
 *   FEVER_WEIGHT as the body heats from a degree above normal to a heat stroke.
 */
const PROMPT_SHARE = 0.3;
const REACTION_WEIGHT = 50;
const IDLE_GRACE = DAY_SECONDS / 3;
const IDLE_FULL = DAY_SECONDS * 1.2;
const IDLE_WEIGHT = 40;
const THIRST_START = 50;
const THIRST_WEIGHT = 20;
const FEVER_START = BODY_TEMPERATURE + 1;
const FEVER_WEIGHT = 25;

/**
 * Lowest scores of the levels. A missed countdown alone, or a whole day of the game idle alone, leaves
 * the explorer tired; a missed countdown and half a day idle make him unresponsive.
 */
export const ALERT_SCORE = 70;
export const TIRED_SCORE = 40;

/** Names of the levels of vigilance, for the screens and for MIRA. */
export const VIGILANCE_LABELS: Readonly<Record<VigilanceLevel, string>> = {
  alert: "Vigilant",
  tired: "Fatigué",
  unresponsive: "Sans réaction",
};

/** Share of the way from `from` to `to` that `value` went, from 0 to 1. */
function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

/** How much faster the countdown runs for an unresponsive explorer: MIRA decides after 10 s of 30. */
export const MIRA_HASTE = 3;

/**
 * Notes how long a crisis took to close, out of the seconds there were, keeping the last few.
 * Whoever closed it, a takeover of MIRA noted before is about an older crisis: it is cleared.
 */
export function noteReaction(state: MissionState, seconds: number, allowed: number): MissionState {
  const reactions = [...state.vigilance.reactions, { seconds, allowed }].slice(-REACTIONS_KEPT);
  return { ...state, vigilance: { ...state.vigilance, reactions, takeover: null } };
}

/** Real seconds the countdown of a crisis runs for each real second, at a level of vigilance. */
export function countdownPace(level: VigilanceLevel): number {
  return level === "unresponsive" ? MIRA_HASTE : 1;
}

/** Keeps that MIRA closed a crisis in the explorer's place, so that a screen can tell him. */
export function takeOver(state: MissionState, takeover: Takeover): MissionState {
  return { ...state, vigilance: { ...state.vigilance, takeover } };
}

/** Any order, click or key in the cockpit shows the explorer is active: his idle time starts again from zero. */
export function heedOrder(state: MissionState): MissionState {
  if (state.vigilance.idleSeconds === 0) {
    return state;
  }
  return { ...state, vigilance: { ...state.vigilance, idleSeconds: 0 } };
}

/** Runs the idle time of the explorer by real seconds, crises included, until the mission is over. */
export function runVigilance(state: MissionState, seconds: number): MissionState {
  if (state.outcome !== "running" || seconds <= 0) {
    return state;
  }
  const idleSeconds = state.vigilance.idleSeconds + seconds;
  return { ...state, vigilance: { ...state.vigilance, idleSeconds } };
}

function slowness({ reactions }: MissionState["vigilance"]): number {
  const lateness = reactions.map(({ seconds, allowed }) => ramp(seconds / allowed, PROMPT_SHARE, 1));
  return lateness.length === 0 ? 0 : lateness.reduce((sum, late) => sum + late, 0) / lateness.length;
}

/** Vigilance of the explorer from 0 to 100, from his reactions, his activity and his body. */
export function vigilanceScore({ vigilance, explorer }: MissionState): number {
  const lost =
    REACTION_WEIGHT * slowness(vigilance) +
    IDLE_WEIGHT * ramp(vigilance.idleSeconds, IDLE_GRACE, IDLE_FULL) +
    THIRST_WEIGHT * ramp(THIRST_START - explorer.hydration, 0, THIRST_START) +
    FEVER_WEIGHT * ramp(explorer.temperature, FEVER_START, HEAT_STROKE);
  return Math.round(Math.max(0, 100 - lost));
}

/** Level of vigilance of the explorer: alert, tired or unresponsive, after ALERT_SCORE and TIRED_SCORE. */
export function vigilanceLevel(state: MissionState): VigilanceLevel {
  const score = vigilanceScore(state);
  if (score >= ALERT_SCORE) {
    return "alert";
  }
  return score >= TIRED_SCORE ? "tired" : "unresponsive";
}

/** The state of the explorer as sent to the QG: plain numbers and words, ready for JSON. */
export interface VitalReport {
  readonly day: number;
  /** Whole minute of the day. */
  readonly minute: number;
  readonly vigilanceScore: number;
  readonly vigilanceLevel: VigilanceLevel;
  /** The last crises closed, oldest first, in seconds to the tenth. */
  readonly reactions: readonly Reaction[];
  /** Whole real seconds since his last order. */
  readonly idleSeconds: number;
  /** From 0 to 100, whole. */
  readonly hydration: number;
  /** Body temperature in degrees Celsius, to the tenth. */
  readonly temperature: number;
  /** Whether the air conditioning of the cockpit runs. */
  readonly cooled: boolean;
  /** Whether MIRA takes the crises left to run out in his place, as his vigilance is low. */
  readonly miraInCharge: boolean;
  /** The last crisis MIRA closed in his place, null if he closed it himself. */
  readonly takeover: Takeover | null;
}

function tenths(value: number): number {
  return Math.round(value * 10) / 10;
}

/**
 * The vital report of the explorer for the QG, which checks that he still reacts promptly.
 * This is the one place to call to send it: the server side turns it into JSON and sends it.
 */
export function vitalReport(state: MissionState): VitalReport {
  const { vigilance, explorer } = state;
  const level = vigilanceLevel(state);
  return {
    day: state.day,
    minute: Math.floor(state.minute),
    vigilanceScore: vigilanceScore(state),
    vigilanceLevel: level,
    reactions: vigilance.reactions.map(({ seconds, allowed }) => ({ seconds: tenths(seconds), allowed })),
    idleSeconds: Math.floor(vigilance.idleSeconds),
    hydration: Math.round(explorer.hydration),
    temperature: tenths(explorer.temperature),
    cooled: isCooled(state),
    miraInCharge: level !== "alert",
    takeover: vigilance.takeover,
  };
}
