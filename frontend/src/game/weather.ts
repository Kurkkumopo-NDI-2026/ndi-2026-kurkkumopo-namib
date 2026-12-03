import type { MissionState } from "./state";

export const DAY_MINUTES = 24 * 60;
const HOTTEST_MINUTE = 14 * 60;

export interface Weather {
  /** Air temperature, in degrees Celsius. */
  readonly air: number;
  /** Sand temperature, in degrees Celsius. */
  readonly ground: number;
  /** Wind speed, in km/h. */
  readonly wind: number;
  /** Relative humidity, in percent. */
  readonly humidity: number;
}

function wrapDay(minutes: number): number {
  return ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
}

/** Namib summer day: 47 °C in the air and 70 °C on the sand at 14:00, cool and still before dawn. */
export function weatherAt(minutes: number): Weather {
  const heat = (Math.cos(((wrapDay(minutes) - HOTTEST_MINUTE) / DAY_MINUTES) * 2 * Math.PI) + 1) / 2;
  return {
    air: Math.round(17 + heat * 30),
    ground: Math.round(14 + heat * 56),
    wind: Math.round(6 + heat * 22),
    humidity: Math.round(34 - heat * 26),
  };
}

/** The weather over the camp as the mission stands. */
export function weatherOf(state: Pick<MissionState, "minute">): Weather {
  return weatherAt(state.minute);
}
