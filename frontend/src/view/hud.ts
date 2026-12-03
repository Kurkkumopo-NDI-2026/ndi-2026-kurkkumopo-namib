import { type MissionState, RAID_DAYS } from "../game/state";

const DAY_MINUTES = 24 * 60;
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

/** Clock time of a minute of the day, as HH:MM. */
export function formatClock(minutes: number): string {
  const minute = Math.floor(wrapDay(minutes));
  const hh = String(Math.floor(minute / 60)).padStart(2, "0");
  const mm = String(minute % 60).padStart(2, "0");
  return `${hh}:${mm}`;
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

export const HUD_FIELDS = ["day", "clock", "air", "ground", "wind", "humidity"] as const;
export type HudField = (typeof HUD_FIELDS)[number];

/** Text of each readout of the visor at a moment of the mission. */
export function hudReadouts(mission: Pick<MissionState, "day" | "minute">): Readonly<Record<HudField, string>> {
  const weather = weatherAt(mission.minute);
  return {
    day: `Jour ${mission.day} / ${RAID_DAYS} · Désert du Namib`,
    clock: formatClock(mission.minute),
    air: `${weather.air} °C`,
    ground: `${weather.ground} °C`,
    wind: `${weather.wind} km/h`,
    humidity: `${weather.humidity} %`,
  };
}
