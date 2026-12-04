import type { MissionState } from "../game/state";
import { surveyDrone } from "../game/survey";
import { HEAT_STROKE, isCooled } from "../game/survival";
import { vigilanceScore } from "../game/vigilance";
import { STORM_WIND, weatherOf } from "../game/weather";
import type { FocusTarget } from "../view/focus";
import type { LayerId } from "./recipes";

/** How a layer sounds now: its presence, 1 at its designed level and 0 when silent, and factors on its pitch and on the cutoff of its filter. */
export interface LayerMix {
  readonly level: number;
  readonly pitch: number;
  readonly tone: number;
}

/** Everything continuous the player should hear at a moment. */
export interface Soundscape {
  readonly layers: Readonly<Record<LayerId, LayerMix>>;
  /** The heartbeat of the explorer near a heat stroke: its level from 0 to 1 and its beats per minute. */
  readonly heart: { readonly level: number; readonly bpm: number };
  /** Cutoff of the low-pass on the master, in hertz: the mix grows dull as vigilance drops. */
  readonly dull: number;
  /** Share of the level let through: the pause menu hushes everything, the black screen of the evening less so. */
  readonly duck: number;
}

/** What the soundscape listens to. */
export interface Place {
  readonly mission: MissionState;
  readonly focused: FocusTarget;
  readonly paused: boolean;
  /** The black screen of the evening holds the game. */
  readonly held?: boolean;
}

/** Presence of the room tone, seated and with a screen in full view. */
export const ROOM_LEVEL = 1;
export const ROOM_FOCUSED_LEVEL = 1.6;
/** The wind as a storm comes closer, and the hiss of the sand ahead of it. */
export const APPROACH_WIND = 0.9;
export const APPROACH_SAND = 0.3;
/** Mission minutes ahead of a forecast sandstorm the wind starts to rise. */
export const APPROACH_MINUTES = 120;
/** How much the rotor pitch rises at full speed and with a full climb. */
export const ROTOR_SPEED_PITCH = 0.25;
export const ROTOR_CLIMB_PITCH = 0.12;
/** The autopilot flies at a pace, not at full stick. */
export const AUTOPILOT_PACE = 0.6;
/** Body temperature the heartbeat comes in at; it is loudest at the heat stroke. */
export const HEART_FROM = 38.5;
export const HEART_BPM = { calm: 56, racing: 92 } as const;
/** Master low-pass: open while alert, down to `closed` hertz once vigilance is gone. */
export const DULL = { open: 18000, closed: 2200 } as const;
/** Share of the level left under the pause menu. */
export const PAUSE_DUCK = 0.05;
/** Share of the level left while the black screen of the evening holds the game: the camp still hums behind it. */
export const EVENING_DUCK = 0.4;

function duckOf({ paused, held }: Place): number {
  if (paused) {
    return PAUSE_DUCK;
  }
  return held ? EVENING_DUCK : 1;
}

const STILL: LayerMix = { level: 0, pitch: 1, tone: 1 };

function ramp(value: number, from: number, to: number): number {
  return Math.min(1, Math.max(0, (value - from) / (to - from)));
}

function present(on: boolean): LayerMix {
  return on ? { ...STILL, level: 1 } : STILL;
}

/** How close a sandstorm is, from 0 to 1: forecast for later today, then 1 while its crisis is open. */
export function stormApproach({ mission }: Place): number {
  if (mission.crises.some(({ kind }) => kind === "sandstorm")) {
    return 1;
  }
  const ahead = mission.forecasts
    .filter(({ kind, day, minute }) => kind === "sandstorm" && day === mission.day && minute >= mission.minute)
    .map(({ minute }) => 1 - (minute - mission.minute) / APPROACH_MINUTES);
  return Math.max(0, ...ahead);
}

/** The wind through the walls follows its speed, roars once the storm blows, with the sand hissing over it. */
function windOf(place: Place): Pick<Record<LayerId, LayerMix>, "wind" | "sand"> {
  const approach = stormApproach(place);
  const blowing = place.mission.storm !== null;
  // The square root lets a light breeze be heard already, the storm still twice as loud as the afternoon wind.
  const level = Math.max(Math.sqrt(Math.min(1, weatherOf(place.mission).wind / STORM_WIND)), approach * APPROACH_WIND);
  return {
    wind: { level, pitch: 1, tone: 0.6 + level },
    sand: { ...STILL, level: blowing ? 1 : approach * APPROACH_SAND },
  };
}

/** The rotors of the survey drone, while its feed fills the view: higher as it speeds up and climbs. */
function rotorOf({ mission, focused }: Place): LayerMix {
  const drone = surveyDrone(mission);
  if (focused !== "Screen_Drone" || drone === null) {
    return STILL;
  }
  const { thrust, strafe, climb } = mission.survey;
  const speed = drone.autopilot === null ? Math.max(Math.abs(thrust), Math.abs(strafe)) : AUTOPILOT_PACE;
  return { level: 1, pitch: 1 + ROTOR_SPEED_PITCH * speed + ROTOR_CLIMB_PITCH * climb, tone: 1 };
}

/** What should sound continuously, from the mission and what fills the view. */
export function soundscape(place: Place): Soundscape {
  const { mission, focused } = place;
  const room = focused === null ? ROOM_LEVEL : ROOM_FOCUSED_LEVEL;
  const screensOn = !mission.devices.monitors.standby;
  const heat = ramp(mission.explorer.temperature, HEART_FROM, HEAT_STROKE);
  const alertness = vigilanceScore(mission) / 100;
  return {
    layers: {
      hum: { ...STILL, level: room },
      whine: { ...STILL, level: screensOn ? room : 0 },
      ...windOf(place),
      climate: present(isCooled(mission)),
      generator: present(mission.camp.generatorOn),
      rotor: rotorOf(place),
    },
    heart: { level: heat, bpm: HEART_BPM.calm + (HEART_BPM.racing - HEART_BPM.calm) * heat },
    dull: DULL.closed + (DULL.open - DULL.closed) * alertness * alertness,
    duck: duckOf(place),
  };
}
