import type { MissionState } from "../game/state";
import { STORM_SUNLIGHT, SUNRISE, SUNSET, weatherAt, weatherOf } from "../game/weather";

/** Radians per second of the turbine rotors for each km/h of wind. */
const ROTOR_PER_KMH = 0.12;
/**
 * Fog of a clear day and of a sandstorm, as near and far distances in metres. On a clear day the relief reads as
 * far as the ridges, 300 m out, and the haze hides what lies past them.
 */
const CLEAR_FOG = [140, 380] as const;
const STORM_FOG = [12, 80] as const;
/** Share of the light of the sky left in the sand of a storm. */
const STORM_DIM = 0.6;

/** Moves a value towards a target by at most `step`. */
export function approach(value: number, target: number, step: number): number {
  return value + Math.max(-step, Math.min(step, target - value));
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** How fast the rotors of the wind turbines turn: with the wind, not at all once braked or broken. */
export function rotorSpeed(mission: MissionState): number {
  const { turbinesBraked, turbinesBroken } = mission.camp;
  return turbinesBraked || turbinesBroken ? 0 : weatherOf(mission).wind * ROTOR_PER_KMH;
}

/** A snake is about while it keeps the robots in, or while the crisis it opened waits for a decision. */
export function snakeAbout(mission: MissionState): boolean {
  return mission.snake !== null || mission.crises.some((crisis) => crisis.kind === "snake");
}

/** The light over the camp, and the fog that closes in with the sand of a storm. */
export interface Look {
  readonly sun: number;
  readonly sky: number;
  /** From 0, the red of dawn and dusk, to 1, the white of noon. */
  readonly whiteness: number;
  /** Where the sun shines from, as x, y, z: it rises in the east, +X, and sets in the west. */
  readonly sunPosition: readonly [number, number, number];
  /** Brightness of the haze behind the dunes, from 0 to 1. */
  readonly haze: number;
  readonly fogNear: number;
  readonly fogFar: number;
}

/**
 * The look of the camp at a minute of the day, with the dust of a storm from 0, clear, to 1, blowing:
 * low and warm light at dawn and dusk, hard at noon, dim and close in the sand.
 */
export function lookOf(minute: number, dust: number): Look {
  const height = weatherAt(minute).sunlight;
  const sunlight = height * mix(1, STORM_SUNLIGHT, dust);
  const course = Math.min(1, Math.max(0, (minute - SUNRISE) / (SUNSET - SUNRISE)));
  const dim = mix(1, STORM_DIM, dust);
  return {
    sun: 1.8 * dim + 1.2 * sunlight,
    sky: 1.1 * dim + 0.3 * sunlight,
    whiteness: height,
    sunPosition: [Math.cos(course * Math.PI) * 90, 15 + height * 85, 40],
    haze: 0.75 * dim + 0.25 * sunlight,
    fogNear: mix(CLEAR_FOG[0], STORM_FOG[0], dust),
    fogFar: mix(CLEAR_FOG[1], STORM_FOG[1], dust),
  };
}
