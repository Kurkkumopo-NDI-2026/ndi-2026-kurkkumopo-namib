import { ENERGY_CAPACITY, type MachineId, type MissionState, type Objective, startMission } from "./state";
import { BODY_TEMPERATURE, HEAT_STROKE } from "./survival";

type Check = (state: MissionState) => boolean;

/** What an objective asks for: a check that the work goes on, kept up for some mission minutes. */
interface Work {
  readonly working: Check;
  readonly minutes: number;
}

/** A machine works while it is out of the camp and not broken down. */
const out =
  (id: MachineId): Check =>
  (state) =>
    state.machines[id].deployed && state.machines[id].status !== "down";

const WORK: Readonly<Partial<Record<string, Work>>> = {
  survey: { working: (state) => out("drone1")(state) || out("drone2")(state), minutes: 120 },
  panels: { working: out("mule"), minutes: 90 },
  samples: { working: out("mule"), minutes: 180 },
  report: { working: (state) => !state.devices.antenna.standby && state.resources.energy > 0, minutes: 60 },
};

function advance(objective: Objective, state: MissionState, minutes: number): Objective {
  const work = WORK[objective.id];
  if (objective.done || objective.day !== state.day || !work?.working(state)) {
    return objective;
  }
  const progress = Math.min(1, objective.progress + minutes / work.minutes);
  return { ...objective, progress, done: progress === 1 };
}

/** Objectives of the day move on while the right machine is at work, and are ticked off once done. */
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
/** As much as all the rest: a lost mission always scores less than a won one. */
export const WIN_BONUS = OBJECTIVES_POINTS + STORES_POINTS + CONDITION_POINTS;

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

/** Final score: objectives done, stores left and Stéphane's condition, plus a bonus once won. */
export function score(state: MissionState): number {
  const done = state.objectives.filter((objective) => objective.done).length / state.objectives.length;
  const points = done * OBJECTIVES_POINTS + storesLeft(state) * STORES_POINTS + condition(state) * CONDITION_POINTS;
  return Math.round(points) + (state.outcome === "won" ? WIN_BONUS : 0);
}
