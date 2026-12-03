import { type MissionState, RAID_DAYS } from "../game/state";
import { DAY_MINUTES, weatherAt } from "../game/weather";

/** Clock time of a minute of the day, as HH:MM. */
export function formatClock(minutes: number): string {
  const minute = Math.floor((((minutes % DAY_MINUTES) + DAY_MINUTES) % DAY_MINUTES));
  const hh = String(Math.floor(minute / 60)).padStart(2, "0");
  const mm = String(minute % 60).padStart(2, "0");
  return `${hh}:${mm}`;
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
