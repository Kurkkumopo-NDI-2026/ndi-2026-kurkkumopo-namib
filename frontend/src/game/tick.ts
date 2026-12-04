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

/**
 * The night goes by at once: the day that ends at dusk hands over to the next one at dawn,
 * and the last one ends the mission.
 */
function advanceClock(state: MissionState, minutes: number): MissionState {
  const minute = state.minute + minutes;
  if (minute < DAY_END) {
    return { ...state, minute };
  }
  if (state.day === RAID_DAYS) {
    return { ...state, minute: DAY_END, outcome: "won" };
  }
  return { ...state, day: state.day + 1, minute: DAY_START };
}

/** Everything that changes with time, in the order it is applied. */
const SYSTEMS: readonly System[] = [
  advanceClock,
  events,
  economize,
  runPower,
  updateMachines,
  survive,
  explore,
  runExpedition,
  advanceObjectives,
];

/**
 * Moves the mission forward by a number of mission minutes.
 * Time stands still while a crisis waits for a decision, and once the mission is over.
 */
export function tick(state: MissionState, minutes: number): MissionState {
  if (state.outcome !== "running" || state.crises.length > 0 || minutes <= 0) {
    return state;
  }
  return SYSTEMS.reduce((current, system) => system(current, minutes, state), state);
}
