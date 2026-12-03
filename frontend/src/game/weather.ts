import type { MissionState } from "./state";

export const DAY_MINUTES = 24 * 60;
const HOTTEST_MINUTE = 14 * 60;
/** The sun is up over the Namib from 06:00 to 19:30 in December. */
export const SUNRISE = 6 * 60;
export const SUNSET = 19 * 60 + 30;

export interface Weather {
  /** Air temperature, in degrees Celsius. */
  readonly air: number;
  /** Sand temperature, in degrees Celsius. */
  readonly ground: number;
  /** Wind speed, in km/h. */
  readonly wind: number;
  /** Relative humidity, in percent. */
  readonly humidity: number;
  /** Share of the full midday sun that reaches the panels, from 0 at night to 1. */
  readonly sunlight: number;
}

function wrapDay(minutes: number): number {
  return ((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES;
}

/** Height of the sun: 0 from dusk to dawn, 1 halfway between them. */
function sunlightAt(minute: number): number {
  const height = Math.sin(((minute - SUNRISE) / (SUNSET - SUNRISE)) * Math.PI);
  return minute > SUNRISE && minute < SUNSET ? Math.round(height * 100) / 100 : 0;
}

/** Namib summer day: 47 °C in the air and 70 °C on the sand at 14:00, cool and still before dawn. */
export function weatherAt(minutes: number): Weather {
  const heat = (Math.cos(((wrapDay(minutes) - HOTTEST_MINUTE) / DAY_MINUTES) * 2 * Math.PI) + 1) / 2;
  return {
    air: Math.round(17 + heat * 30),
    ground: Math.round(14 + heat * 56),
    wind: Math.round(6 + heat * 22),
    humidity: Math.round(34 - heat * 26),
    sunlight: sunlightAt(wrapDay(minutes)),
  };
}

/** The weather over the camp as the mission stands. */
export function weatherOf(state: Pick<MissionState, "minute">): Weather {
  return weatherAt(state.minute);
}
