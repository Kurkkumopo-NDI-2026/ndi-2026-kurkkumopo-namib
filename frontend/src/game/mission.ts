import { workPace } from "./kit";
import { ENERGY_CAPACITY, type MachineId, type MissionState, type Objective, startMission } from "./state";
import { mappedShare } from "./survey";
import { BODY_TEMPERATURE, HEAT_STROKE } from "./survival";
import { relayPace, sitesShare, territoryShare } from "./territory";

/** What does the work of an objective: a machine, or the antenna that sends the report. */
export type Worker = MachineId | "antenna";

/**
 * What an objective asks for: one of its workers at work, kept up for some mission minutes.
 * The survey of Dune 7 is not in it: it follows the cells the drone maps, flown by hand.
 */
export interface Work {
  readonly workers: readonly Worker[];
  readonly minutes: number;
}

export const WORK: Readonly<Partial<Record<string, Work>>> = {
  panels: { workers: ["mule"], minutes: 90 },
  samples: { workers: ["mule"], minutes: 180 },
  report: { workers: ["antenna"], minutes: 60 },
};

/** A machine works while it is out of the camp and not broken down; the antenna while it runs on the camp's energy. */
export function atWork(state: MissionState, worker: Worker): boolean {
  if (worker === "antenna") {
    return !state.devices.antenna.standby && state.resources.energy > 0;
  }
  return state.machines[worker].deployed && state.machines[worker].status !== "down";
}

function advance(objective: Objective, state: MissionState, minutes: number): Objective {
  const work = WORK[objective.id];
  if (objective.done || objective.day !== state.day) {
    return objective;
  }
  if (objective.id === "survey") {
    const progress = mappedShare(state);
    return { ...objective, progress, done: progress === 1 };
  }
  if (!work?.workers.some((worker) => atWork(state, worker))) {
    return objective;
  }
  const pace = workPace(state) * relayPace(state, objective.id);
  const progress = Math.min(1, objective.progress + (minutes / work.minutes) * pace);
  return { ...objective, progress, done: progress === 1 };
}

/**
 * Objectives of the day move on while the right machine is at work, at the pace the kit of the
 * sortie allows, and are ticked off once done. The survey stands as far as Dune 7 is mapped.
 */
export function advanceObjectives(state: MissionState, minutes: number, before: MissionState): MissionState {
  if (state.day !== before.day) {
    return state;
  }
  return { ...state, objectives: state.objectives.map((objective) => advance(objective, state, minutes)) };
}

/** Weights of the score: objectives count as much as the stores and the explorer together. */
const OBJECTIVES_POINTS = 500;
const STORES_POINTS = 250;
const CONDITION_POINTS = 250;
/** Exploring counts as much as the stores: the sites found most, the share of the territory seen the rest. */
const SITES_POINTS = 150;
const TERRITORY_POINTS = 100;
/** As much as all the rest: a lost mission always scores less than a won one. */
export const WIN_BONUS = OBJECTIVES_POINTS + STORES_POINTS + CONDITION_POINTS + SITES_POINTS + TERRITORY_POINTS;

/** Stores are counted against what the camp had at the start, energy against what it can hold. */
const FULL_STORES = { ...startMission(0).resources, energy: ENERGY_CAPACITY };
const STORE_KINDS = ["energy", "water", "fuel", "parts"] as const;

function share(value: number, full: number): number {
  return Math.min(1, Math.max(0, value / full));
}

function storesLeft({ resources }: MissionState): number {
  const total = STORE_KINDS.reduce((sum, kind) => sum + share(resources[kind], FULL_STORES[kind]), 0);
  return total / STORE_KINDS.length;
}

function condition({ explorer }: MissionState): number {
  const coolness = share(HEAT_STROKE - explorer.temperature, HEAT_STROKE - BODY_TEMPERATURE);
  return (share(explorer.hydration, 100) + coolness) / 2;
}

function explored(state: MissionState): number {
  return sitesShare(state) * SITES_POINTS + territoryShare(state) * TERRITORY_POINTS;
}

/** Final score: objectives done, stores left, Stéphane's condition and the territory explored, plus a bonus once won. */
export function score(state: MissionState): number {
  const done = state.objectives.filter((objective) => objective.done).length / state.objectives.length;
  const kept = storesLeft(state) * STORES_POINTS + condition(state) * CONDITION_POINTS;
  const points = done * OBJECTIVES_POINTS + kept + explored(state);
  return Math.round(points) + (state.outcome === "won" ? WIN_BONUS : 0);
}
