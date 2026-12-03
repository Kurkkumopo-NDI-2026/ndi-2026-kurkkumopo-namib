import { DAY_END, DAY_START, type MissionState, RAID_DAYS } from "./state";

/**
 * Moves the mission forward by a number of mission minutes. The night goes by at once:
 * the day that ends at dusk hands over to the next one at dawn, and the last one ends the mission.
 */
export function tick(state: MissionState, minutes: number): MissionState {
  if (state.over || minutes <= 0) {
    return state;
  }
  const minute = state.minute + minutes;
  if (minute < DAY_END) {
    return { ...state, minute };
  }
  if (state.day === RAID_DAYS) {
    return { ...state, minute: DAY_END, over: true };
  }
  return { ...state, day: state.day + 1, minute: DAY_START };
}
