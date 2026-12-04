import { analyse } from "./cartography";
import { economize } from "./economy";
import { events } from "./events";
import { runExpedition } from "./expedition";
import { updateMachines } from "./machines";
import { advanceObjectives } from "./mission";
import { runPower } from "./power";
import { DAY_END, DAY_START, type MissionState, RAID_DAYS } from "./state";
import { survive } from "./survival";
import { explore } from "./territory";

/**
 * One thing that changes as mission time goes by. `before` is the mission when the step started:
 * a day that differs from it means the night went by.
 */
export type System = (state: MissionState, minutes: number, before: MissionState) => MissionState;

/** Everything that changes with time once the clock has moved, in the order it is applied. */
const SYSTEMS: readonly System[] = [
  events,
  economize,
  runPower,
  updateMachines,
  survive,
  explore,
  runExpedition,
  analyse,
  advanceObjectives,
];

function runSystems(moved: MissionState, minutes: number, before: MissionState): MissionState {
  return SYSTEMS.reduce((current, system) => system(current, minutes, before), moved);
}

/** True once a day of the raid is over and the explorer still lives: the night waits for `nextDay`. */
export function atDusk(state: MissionState): boolean {
  return state.outcome === "running" && state.minute >= DAY_END;
}

/**
 * Moves the mission forward by a number of mission minutes, never past dusk: the last day ends the mission
 * there, the others wait for `nextDay`. Time stands still while a crisis waits for a decision, at dusk,
 * and once the mission is over.
 */
export function tick(state: MissionState, minutes: number): MissionState {
  if (state.outcome !== "running" || state.crises.length > 0 || minutes <= 0 || atDusk(state)) {
    return state;
  }
  const minute = Math.min(DAY_END, state.minute + minutes);
  const won = minute === DAY_END && state.day === RAID_DAYS;
  return runSystems({ ...state, minute, outcome: won ? "won" : "running" }, minute - state.minute, state);
}

/**
 * The night goes by at once: each system accounts for it as the day changes, and the next day starts at dawn.
 * Only a mission at dusk has a night to go through; any other is returned as it is.
 */
export function nextDay(state: MissionState): MissionState {
  if (!atDusk(state)) {
    return state;
  }
  return runSystems({ ...state, day: state.day + 1, minute: DAY_START }, 0, state);
}

/**
 * Plays the mission forward as `tick` does, but goes through the night at once when the step reaches dusk,
 * without the evening of the page. For simulated raids and projections; the minutes past dusk are dropped.
 */
export function playThrough(state: MissionState, minutes: number): MissionState {
  return nextDay(tick(state, minutes));
}
