import { workPace } from "./kit";
import type { MachineId, MissionState, Objective } from "./state";
import { cartographyProgress } from "./cartography";
import { relayPace } from "./territory";

/** What does the work of an objective: a machine, or the antenna that sends the report. */
export type Worker = MachineId | "antenna";

/**
 * What an objective asks for: one of its workers at work, kept up for some mission minutes.
 * The map of the canyon is not in it: it follows its own steps, see `cartography.ts`.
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
    // A mule called back on its way keeps what was done: the objective never goes backwards.
    const progress = Math.max(objective.progress, cartographyProgress(state));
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
 * sortie allows, and are ticked off once done. The map of the canyon stands as far as its steps are done.
 */
export function advanceObjectives(state: MissionState, minutes: number, before: MissionState): MissionState {
  if (state.day !== before.day) {
    return state;
  }
  return { ...state, objectives: state.objectives.map((objective) => advance(objective, state, minutes)) };
}
