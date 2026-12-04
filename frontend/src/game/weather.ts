import type { MissionState } from "./state";

export const DAY_MINUTES = 24 * 60;
const HOTTEST_MINUTE = 14 * 60;
/** The sun is up over the Namib from 06:00 to 19:30 in December. */
export const SUNRISE = 6 * 60;
export const SUNSET = 19 * 60 + 30;
/** Wind of a sandstorm, in km/h, well past what the wind turbines bear. */
export const STORM_WIND = 90;
/** Share of the sun that gets through the sand of a storm. */
export const STORM_SUNLIGHT = 0.1;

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

/** The weather over the camp as the mission stands: a sandstorm brings strong wind and hides the sun. */
export function weatherOf(state: Pick<MissionState, "minute"> & Partial<Pick<MissionState, "storm">>): Weather {
  const weather = weatherAt(state.minute);
  if (!state.storm) {
    return weather;
  }
  return { ...weather, wind: STORM_WIND, sunlight: Math.round(weather.sunlight * STORM_SUNLIGHT * 100) / 100 };
}
