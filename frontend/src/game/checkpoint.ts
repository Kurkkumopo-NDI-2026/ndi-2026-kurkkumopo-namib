import { type MissionState, startMission } from "./state";

/**
 * Where a lost day starts again: the mission as it stood at dawn of the day under way, the night's effects and the
 * draws of the day already in it, with the seed as it was. Kept by the page, out of the mission, with the count of
 * the days played again since the raid started.
 */
export interface Checkpoint {
  readonly dawn: MissionState;
  readonly restarts: number;
}

/** The checkpoint of a new raid: its first dawn, nothing played again yet. */
export function raidStart(seed: number): Checkpoint {
  return { dawn: startMission(seed), restarts: 0 };
}

/** The checkpoint once a new day starts, at its dawn. */
export function dawnOf(checkpoint: Checkpoint, dawn: MissionState): Checkpoint {
  return { ...checkpoint, dawn };
}

/**
 * The day played again from its dawn: the mission as it stood then, and one more restart counted. With the same
 * seed, the same draws come the same way, unless the explorer acts differently.
 */
export function restart(checkpoint: Checkpoint): { readonly checkpoint: Checkpoint; readonly mission: MissionState } {
  return { checkpoint: { ...checkpoint, restarts: checkpoint.restarts + 1 }, mission: checkpoint.dawn };
}
