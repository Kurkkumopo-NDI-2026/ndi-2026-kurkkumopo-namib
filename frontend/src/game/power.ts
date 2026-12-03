import { DAY_END, DAY_START, DEVICE_IDS, type DeviceId, ENERGY_CAPACITY, type MissionState } from "./state";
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
/** Fuel the backup generator burns, in litres per hour. */
export const GENERATOR_LITRES_PER_HOUR = 1;
/** What MIRA puts on standby when the batteries run out, least important first: the cockpit stays cool. */
export const SHED_ORDER: readonly DeviceId[] = ["lab", "droneCharger", "robotCharger", "monitors", "antenna", "climate"];
/** MIRA gives a shed device back once the batteries hold this much, in kWh: the air conditioning first and early. */
export const RESTORE_CLIMATE_KWH = 1.5;
export const RESTORE_KWH = 6;
/** The night between dusk and dawn, gone by at once: nine hours without sun. */
export const NIGHT_HOURS = (DAY_MINUTES - (DAY_END - DAY_START)) / 60;
/** The wind of the night is the wind halfway between dusk and dawn. */
const NIGHT_MIDDLE = DAY_END + (NIGHT_HOURS * 60) / 2;
/** Long steps are run in slices this long, so that the sun and the wind follow the hour. */
const SLICE_MINUTES = 15;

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

function generatorHours(state: MissionState, hours: number): number {
  return state.camp.generatorOn ? Math.min(hours, state.resources.fuel / GENERATOR_LITRES_PER_HOUR) : 0;
}

/** Energy the batteries gain over some hours, in kWh: a loss when negative. The generator runs while fuel lasts. */
function gainKwh(state: MissionState, hours: number): number {
  const { net, generator } = powerBalance(state);
  return ((net - generator) * hours + GENERATOR_WATTS * generatorHours(state, hours)) / 1000;
}

function shedDevice(state: MissionState, id: DeviceId): MissionState {
  const device = { ...state.devices[id], standby: true };
  return { ...state, devices: { ...state.devices, [id]: device }, shed: [...state.shed, id] };
}

/** MIRA puts devices on standby, least important first, until the batteries carry the camp over some hours. */
function shedUntilCarried(state: MissionState, hours: number): MissionState {
  let current = state;
  for (const id of SHED_ORDER) {
    if (current.resources.energy + gainKwh(current, hours) >= 0) {
      return current;
    }
    if (!current.devices[id].standby) {
      current = shedDevice(current, id);
    }
  }
  return current;
}

/**
 * MIRA switches back on the most important device she shed, once the batteries have recovered.
 * A device the player put on standby is not hers to switch.
 */
function restoreDevice(state: MissionState): MissionState {
  const id = SHED_ORDER.filter((shed) => state.shed.includes(shed)).at(-1);
  if (id === undefined || state.resources.energy < (id === "climate" ? RESTORE_CLIMATE_KWH : RESTORE_KWH)) {
    return state;
  }
  const device = { ...state.devices[id], standby: false };
  return { ...state, devices: { ...state.devices, [id]: device }, shed: state.shed.filter((shed) => shed !== id) };
}

/**
 * The camp over a few hours at a given minute of the day, the clock left alone.
 * Consumption never goes beyond production and what the batteries hold: MIRA sheds the rest.
 */
function runSlice(state: MissionState, minute: number, hours: number): MissionState {
  const at = shedUntilCarried({ ...state, minute }, hours);
  const fuel = Math.max(0, at.resources.fuel - generatorHours(at, hours) * GENERATOR_LITRES_PER_HOUR);
  const energy = Math.min(ENERGY_CAPACITY, Math.max(0, at.resources.energy + gainKwh(at, hours)));
  return {
    ...at,
    minute: state.minute,
    resources: { ...at.resources, energy, fuel },
    camp: { ...at.camp, generatorOn: at.camp.generatorOn && fuel > 0 },
  };
}

/** The camp from a minute of the day, for some minutes, in slices. */
function runDay(state: MissionState, from: number, minutes: number): MissionState {
  let current = state;
  for (let done = 0; done < minutes; done += SLICE_MINUTES) {
    const length = Math.min(SLICE_MINUTES, minutes - done);
    current = runSlice(restoreDevice(current), from + done + length / 2, length / 60);
  }
  return current;
}

/**
 * System of `tick`: the batteries follow the energy balance between 0 and their capacity,
 * the generator burns fuel until the tank is empty, and MIRA sheds devices when the batteries run out.
 * When the day changes, the night is accounted for in one go with the devices left running.
 */
export function runPower(state: MissionState, minutes: number, before: MissionState): MissionState {
  const day = runDay(state, before.minute, Math.min(minutes, DAY_END - before.minute));
  return state.day === before.day ? day : runSlice(day, NIGHT_MIDDLE, NIGHT_HOURS);
}

/** What MIRA would shed tonight if the night came now, so that the player can choose first. */
export function nightShedding(state: MissionState): readonly DeviceId[] {
  return runSlice(state, NIGHT_MIDDLE, NIGHT_HOURS).shed.filter((id) => !state.shed.includes(id));
}
