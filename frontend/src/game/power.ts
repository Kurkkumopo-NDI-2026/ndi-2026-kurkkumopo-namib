import { DEVICE_IDS, type DeviceId, type MissionState } from "./state";
import { DAY_MINUTES, weatherOf } from "./weather";

/** Output of the solar panels when the sun is highest, in watts. */
export const SOLAR_PEAK_WATTS = 2200;
/** The panels see the sun from 06:00 to 19:00. */
const SUNRISE = 6 * 60;
const SUNSET = 19 * 60;
/** Output of the wind turbines for each km/h of wind, in watts. */
export const WIND_WATTS_PER_KMH = 25;
/** Output of the backup generator while it runs, in watts. */
export const GENERATOR_WATTS = 1000;

/** Where the power of the camp comes from and where it goes, in watts. */
export interface PowerBalance {
  readonly solar: number;
  readonly wind: number;
  readonly generator: number;
  readonly production: number;
  /** What each device draws: nothing on standby. */
  readonly devices: Readonly<Record<DeviceId, number>>;
  readonly consumption: number;
  /** Production minus consumption: a deficit drains the batteries. */
  readonly net: number;
}

function solarWatts(state: MissionState): number {
  const minute = state.minute % DAY_MINUTES;
  if (state.camp.panelsFolded || minute <= SUNRISE || minute >= SUNSET) {
    return 0;
  }
  return Math.round(SOLAR_PEAK_WATTS * Math.sin((Math.PI * (minute - SUNRISE)) / (SUNSET - SUNRISE)));
}

function windWatts(state: MissionState): number {
  const { turbinesBraked, turbinesBroken } = state.camp;
  return turbinesBraked || turbinesBroken ? 0 : weatherOf(state).wind * WIND_WATTS_PER_KMH;
}

function generatorWatts(state: MissionState): number {
  return state.camp.generatorOn && state.resources.fuel > 0 ? GENERATOR_WATTS : 0;
}

/** The energy balance of the camp as it stands, as the cockpit shows it. */
export function powerBalance(state: MissionState): PowerBalance {
  const drawn = DEVICE_IDS.map((id): [DeviceId, number] => {
    const device = state.devices[id];
    return [id, device.standby ? 0 : device.watts];
  });
  const solar = solarWatts(state);
  const wind = windWatts(state);
  const generator = generatorWatts(state);
  const production = solar + wind + generator;
  const consumption = drawn.reduce((sum, [, watts]) => sum + watts, 0);
  const devices = Object.fromEntries(drawn) as Record<DeviceId, number>;
  return { solar, wind, generator, production, devices, consumption, net: production - consumption };
}
