import type { Explorer, MissionState, Resources } from "./state";
import { weatherAt } from "./weather";

/** Body temperature of a rested explorer, in degrees Celsius. */
export const BODY_TEMPERATURE = 37;
/** Body temperature of a heat stroke, which ends the mission. */
export const HEAT_STROKE = 40;
/** Above this air temperature, a cockpit that is not cooled heats the explorer up. */
export const HOT_AIR = 35;

/**
 * Litres drunk per degree of air and per minute in a cooled cockpit: about 2.1 L over a day of
 * watch. With the night's water, a careful player ends the raid with about 2 of the 12 L.
 */
const WATER_PER_DEGREE_MINUTE = 0.00006;
/** A cockpit that is not cooled doubles the thirst: the water lasts less than three days. */
const UNCOOLED_THIRST = 2;
/** Hydration lost per degree of air and per minute once the water is gone. */
const HYDRATION_PER_DEGREE_MINUTE = 0.01;
/** Hydration won back per minute while there is water to drink. */
const HYDRATION_RECOVERY_PER_MINUTE = 0.5;
/**
 * Body heat gained per degree of air above HOT_AIR and per minute: at 47 °C, a heat stroke
 * comes after about 90 mission minutes, some 27 real seconds to react.
 */
const HEATING_PER_DEGREE_MINUTE = 0.003;
/** Body heat lost per minute back towards BODY_TEMPERATURE. */
const COOLING_PER_MINUTE = 0.05;
/** Water drunk over a night. */
export const NIGHT_WATER = 0.6;
/** Hydration lost over a night without any water. */
const NIGHT_THIRST = 40;

interface Body {
  readonly resources: Resources;
  readonly explorer: Explorer;
}

/** The cockpit is cooled while its air conditioning runs and the camp has energy for it. */
export function isCooled(state: Pick<MissionState, "devices" | "resources">): boolean {
  return !state.devices.climate.standby && state.resources.energy > 0;
}

function bodyHeat(temperature: number, air: number, cooled: boolean, minutes: number): number {
  if (!cooled && air > HOT_AIR) {
    return temperature + (air - HOT_AIR) * HEATING_PER_DEGREE_MINUTE * minutes;
  }
  return Math.max(BODY_TEMPERATURE, temperature - COOLING_PER_MINUTE * minutes);
}

function daytime(state: MissionState, minutes: number, minute: number): Body {
  const air = weatherAt(minute).air;
  const cooled = isCooled(state);
  const thirst = air * (cooled ? 1 : UNCOOLED_THIRST) * minutes;
  const { water } = state.resources;
  const { hydration, temperature } = state.explorer;
  return {
    resources: { ...state.resources, water: Math.max(0, water - thirst * WATER_PER_DEGREE_MINUTE) },
    explorer: {
      hydration:
        water > 0
          ? Math.min(100, hydration + HYDRATION_RECOVERY_PER_MINUTE * minutes)
          : Math.max(0, hydration - thirst * HYDRATION_PER_DEGREE_MINUTE),
      temperature: bodyHeat(temperature, air, cooled, minutes),
    },
  };
}

/** The night's water is drunk in one go, and the body rests. */
function night(state: MissionState): Body {
  const { water } = state.resources;
  const shortfall = Math.max(0, NIGHT_WATER - water);
  return {
    resources: { ...state.resources, water: Math.max(0, water - NIGHT_WATER) },
    explorer: {
      hydration: Math.max(0, state.explorer.hydration - (NIGHT_THIRST * shortfall) / NIGHT_WATER),
      temperature: BODY_TEMPERATURE,
    },
  };
}

function lossReason({ resources, explorer }: Body): MissionState["lossReason"] {
  if (explorer.temperature >= HEAT_STROKE) {
    return "heat";
  }
  return resources.water <= 0 && explorer.hydration <= 0 ? "water" : null;
}

/** Stéphane drinks from the reserve and feels the heat of the cockpit; it may end the mission. */
export function survive(state: MissionState, minutes: number, before: MissionState): MissionState {
  if (state.outcome !== "running") {
    return state;
  }
  const body = state.day === before.day ? daytime(state, minutes, before.minute) : night(state);
  const reason = lossReason(body);
  return { ...state, ...body, outcome: reason === null ? "running" : "lost", lossReason: reason };
}
