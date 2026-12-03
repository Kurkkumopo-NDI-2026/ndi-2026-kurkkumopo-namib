/** Days of the raid, as in the brief of the mission: four days out of the camp. */
export const RAID_DAYS = 4;
/** The watch starts before dawn and ends after dusk, in minutes of the day. */
export const DAY_START = 5 * 60;
export const DAY_END = 20 * 60;
/** Mission minutes for one real second: a day of watch lasts four and a half minutes. */
export const MISSION_MINUTES_PER_SECOND = (DAY_END - DAY_START) / 270;

/** Everything the game knows about the mission. Screens and MIRA only read it. */
export interface MissionState {
  /** Seed of the next random draw. */
  readonly seed: number;
  /** Day of the raid, from 1. */
  readonly day: number;
  /** Minute of the day. */
  readonly minute: number;
  /** Set once the last day is over. */
  readonly over: boolean;
}

/** The mission at the first briefing. The same seed replays the same mission. */
export function startMission(seed: number): MissionState {
  return { seed, day: 1, minute: DAY_START, over: false };
}
