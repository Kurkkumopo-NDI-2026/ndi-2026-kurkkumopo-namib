import { applyCommand, type Command } from "./commands";
import { decide } from "./decisions";
import { nightShedding } from "./power";
import {
  type Crisis,
  type CrisisKind,
  DAY_END,
  DEVICE_IDS,
  type DeviceId,
  type Forecast,
  type LossReason,
  MACHINE_IDS,
  type MachineId,
  type MachineStatus,
  type MissionState,
} from "./state";
import { tick } from "./tick";
import { vigilanceLevel } from "./vigilance";

/**
 * Where the mission is heading, played forward on a copy with the real `tick`, so that every system of the game is in
 * it. A projection never reveals what the seed of the mission will draw:
 *
 * - it is played with seeds of its own, never the mission's, and with no day planned ahead: the events not announced
 *   yet (`upcoming`), the kit check and the snake among them, are left out, as the player cannot know them;
 * - an announced forecast gives two branches, it comes or it does not, the first weighted by its reliability;
 * - a crisis that opens on the way, or is open from the start, is closed as it would be if nobody answered: its last
 *   option for an alert explorer, MIRA's safest one otherwise;
 * - what a crisis leaves to chance is played twice: the numbers come from the lucky draw, nothing breaks, and the
 *   unlucky draw tells what is at risk.
 *
 * Projections stop at dusk: the night is told by what MIRA would shed over it.
 */

/** Last minute a projection reaches: one before dusk, as the night goes by at once. */
export const DUSK = DAY_END - 1;
/**
 * Mission minutes of each step. A day of watch is 180 steps, under a millisecond on a laptop (see the test of its
 * cost); the energy runs in its own 15-minute slices whatever the step, and a drone heads home within a step.
 */
export const STEP_MINUTES = 5;
/** Seeds whose first eight draws are all at least 0.7, and all under 0.15: nothing breaks, everything that can does. */
export const LUCKY_SEED = 16561;
export const UNLUCKY_SEED = 515146;

/** A machine at the end of a projection. */
export interface MachineOutlook {
  readonly battery: number;
  readonly status: MachineStatus;
  readonly deployed: boolean;
}

/** The mission at the end of one branch of a projection, and what it went through on the way. */
export interface Outlook {
  /** Minute of the day it ends at. */
  readonly minute: number;
  readonly energy: number;
  /** The lowest the batteries go, and when. */
  readonly low: { readonly energy: number; readonly minute: number };
  /** When MIRA first sheds a device on the way, and every device she sheds, or `null` when she sheds none. */
  readonly shedding: { readonly minute: number; readonly devices: readonly DeviceId[] } | null;
  /** What MIRA would shed over the night, once at dusk. */
  readonly night: readonly DeviceId[];
  readonly water: number;
  readonly fuel: number;
  readonly machines: Readonly<Record<MachineId, MachineOutlook>>;
  /** Share of the objective of the day done, from 0 to 1, or `null` when the day has none. */
  readonly objective: number | null;
  /** The hottest Stéphane gets, and the least hydrated. */
  readonly temperature: number;
  readonly hydration: number;
  readonly lost: LossReason | null;
  /** What chance may break on the way: machines, and the panels under the sand. */
  readonly risk: { readonly machines: readonly MachineId[]; readonly panels: boolean };
}

/** An announced event, if it comes. */
export interface ForecastBranch {
  readonly kind: CrisisKind;
  readonly minute: number;
  readonly probability: number;
  readonly outlook: Outlook;
}

export interface Projection {
  /** Nothing announced comes. */
  readonly calm: Outlook;
  /** The first announced event comes, or `null` when none is announced. */
  readonly forecast: ForecastBranch | null;
}

/** A projection without an order and with one. */
export interface Comparison {
  readonly without: Projection;
  readonly with: Projection;
}

/** The option a crisis gets when nobody answers, as `runCountdown` takes it. */
function defaultOption(state: MissionState, crisis: Crisis): number {
  return vigilanceLevel(state) === "alert" ? crisis.options.length - 1 : 0;
}

interface Track {
  readonly state: MissionState;
  readonly low: { readonly energy: number; readonly minute: number };
  readonly shedAt: number | null;
  readonly shed: readonly DeviceId[];
  readonly temperature: number;
  readonly hydration: number;
  /** A crisis was closed on the way: chance may have played. */
  readonly drew: boolean;
}

function startTrack(state: MissionState, drew: boolean): Track {
  const { energy } = state.resources;
  const { temperature, hydration } = state.explorer;
  return { state, low: { energy, minute: state.minute }, shedAt: null, shed: [], temperature, hydration, drew };
}

function follow(track: Track, next: MissionState, before: MissionState): Track {
  const newly = next.shed.filter((id) => !before.shed.includes(id) && !track.shed.includes(id));
  const { energy } = next.resources;
  return {
    state: next,
    low: energy < track.low.energy ? { energy, minute: next.minute } : track.low,
    shedAt: track.shedAt ?? (newly.length > 0 ? before.minute : null),
    shed: [...track.shed, ...newly],
    temperature: Math.max(track.temperature, next.explorer.temperature),
    hydration: Math.min(track.hydration, next.explorer.hydration),
    drew: track.drew,
  };
}

/** One step: a crisis on the way is closed as nobody answered, otherwise the clock moves on. */
function step(track: Track, until: number): Track {
  const { state } = track;
  const crisis = state.crises.at(0);
  const next = crisis
    ? decide(state, crisis.id, defaultOption(state, crisis))
    : tick(state, Math.min(STEP_MINUTES, until - state.minute));
  return { ...follow(track, next, state), drew: track.drew || crisis !== undefined };
}

function play(start: MissionState, until: number, drew: boolean): Track {
  let track = startTrack(start, drew);
  while (track.state.outcome === "running" && track.state.minute < until) {
    track = step(track, until);
  }
  return track;
}

function machinesOf(state: MissionState): Record<MachineId, MachineOutlook> {
  const entries = MACHINE_IDS.map((id) => {
    const { battery, status, deployed } = state.machines[id];
    return [id, { battery, status, deployed }] as const;
  });
  return Object.fromEntries(entries) as Record<MachineId, MachineOutlook>;
}

function outlookOf(track: Track, risk: Outlook["risk"]): Outlook {
  const { state } = track;
  const objective = state.objectives.find((candidate) => candidate.day === state.day);
  return {
    minute: state.minute,
    energy: state.resources.energy,
    low: track.low,
    shedding: track.shedAt === null ? null : { minute: track.shedAt, devices: track.shed },
    night: state.outcome === "running" && state.minute >= DUSK ? nightShedding(state) : [],
    water: state.resources.water,
    fuel: state.resources.fuel,
    machines: machinesOf(state),
    objective: objective ? objective.progress : null,
    temperature: track.temperature,
    hydration: track.hydration,
    lost: state.lossReason,
    risk,
  };
}

const SEVERITY: Readonly<Record<MachineStatus, number>> = { ok: 0, degraded: 1, down: 2 };

function riskOf(lucky: MissionState, unlucky: MissionState): Outlook["risk"] {
  const machines = MACHINE_IDS.filter(
    (id) => SEVERITY[unlucky.machines[id].status] > SEVERITY[lucky.machines[id].status],
  );
  return { machines, panels: unlucky.camp.panelsSanded && !lucky.camp.panelsSanded };
}

/** The copy a branch is played on: seeds of its own, no day left to plan, only the forecasts of the branch. */
function blind(state: MissionState, seed: number, forecasts: MissionState["forecasts"]): MissionState {
  return { ...state, seed, upcoming: [], forecasts, plannedDay: Math.max(state.plannedDay, state.day) };
}

function branch(state: MissionState, until: number, forecasts: MissionState["forecasts"], command?: Command): Outlook {
  const run = (seed: number): Track => {
    const start = blind(state, seed, forecasts);
    return play(command ? applyCommand(start, command) : start, until, command?.type === "choose");
  };
  const lucky = run(LUCKY_SEED);
  const risk = lucky.drew ? riskOf(lucky.state, run(UNLUCKY_SEED).state) : { machines: [], panels: false };
  return outlookOf(lucky, risk);
}

/**
 * Where the mission is heading until a minute of the day, dusk at the latest, with an order given first if any.
 * See the head of this module for what it leaves out.
 */
export function project(state: MissionState, until: number = DUSK, command?: Command): Projection {
  const end = Math.max(state.minute, Math.min(until, DUSK));
  const announced = state.forecasts
    .filter((forecast) => forecast.day === state.day && forecast.minute <= end)
    .reduce<Forecast | null>((first, next) => (first && first.minute <= next.minute ? first : next), null);
  const calm = branch(state, end, [], command);
  if (!announced) {
    return { calm, forecast: null };
  }
  const { kind, minute, probability } = announced;
  const outlook = branch(state, end, [{ ...announced, probability: 1 }], command);
  return { calm, forecast: { kind, minute, probability, outlook } };
}

/** The difference an order makes until a minute of the day: the projection without it and with it. */
export function compare(state: MissionState, command: Command, until: number = DUSK): Comparison {
  return { without: project(state, until), with: project(state, until, command) };
}

/** The energy expected at the end, the branches weighted by the reliability of the forecast. */
export function expectedEnergy({ calm, forecast }: Projection): number {
  if (!forecast) {
    return calm.energy;
  }
  return forecast.probability * forecast.outlook.energy + (1 - forecast.probability) * calm.energy;
}

/** Mission minutes a remembered result is kept, while nothing the player controls changes. */
export const KEEP_MINUTES = 5;

/** What a projection depends on beyond the slow drift of the stores, coarse enough to stay the same for a few frames. */
function stateKey(state: MissionState): string {
  return JSON.stringify([
    state.day,
    Math.floor(state.minute / KEEP_MINUTES),
    state.outcome,
    state.crises.map(({ id }) => id),
    state.forecasts,
    state.storm,
    state.snake,
    state.kit.fixed,
    state.camp,
    state.shed,
    DEVICE_IDS.map((id) => state.devices[id].standby),
    MACHINE_IDS.map((id) => [state.machines[id].deployed, state.machines[id].status]),
  ]);
}

/**
 * Remembers the last result of a computation on the mission, such as a projection shown on a screen painted every
 * frame: it runs again once the clock has moved on by KEEP_MINUTES or a control has changed.
 */
export function remembered<T>(compute: (state: MissionState) => T): (state: MissionState) => T {
  let key: string | null = null;
  let value: T;
  return (state) => {
    const next = stateKey(state);
    if (next !== key) {
      key = next;
      value = compute(state);
    }
    return value;
  };
}
