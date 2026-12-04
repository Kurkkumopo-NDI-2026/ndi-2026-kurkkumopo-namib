import { workPace } from "./kit";
import type { MachineId, MissionState, Stick, Survey } from "./state";
import { vigilanceLevel } from "./vigilance";
import { inZone, PLAY_AREA, ZONES } from "./zones";

/** Metres a drone flies per real second, forward or back, at the full pace of the day's work. */
export const DRONE_SPEED = 3.5;
/** Radians a drone turns per real second: a half turn takes two seconds. */
export const TURN_RATE = Math.PI / 2;
/** Share of DRONE_SPEED MIRA flies at: more carefully than the explorer. */
export const MIRA_PACE = 0.5;
/** Real seconds of neutral stick before MIRA takes it, while the explorer is alert, then once he is not. */
export const AUTOPILOT_DELAY = { alert: 12, drowsy: 4 } as const;
/** Side of a cell of the grid of Dune 7, in metres. */
export const CELL_SIZE = 6;
/** A cell is mapped once the drone passes within this distance of its centre, in metres. */
export const SENSOR_RANGE = 4.5;
/** Longest stretch of real time flown in one go: a long frame is cut so that no cell is skipped. */
const STEP_SECONDS = 0.1;

/** Centre of a cell of the grid, in the frame of the zones. */
export interface Cell {
  readonly x: number;
  readonly z: number;
}

function gridOfDune(): readonly Cell[] {
  const { x, z, radius } = ZONES.dune7;
  const half = Math.ceil(radius / CELL_SIZE);
  const offsets = Array.from({ length: 2 * half }, (_, i) => (i - half + 0.5) * CELL_SIZE);
  return offsets
    .flatMap((dz) => offsets.map((dx) => ({ x: x + dx, z: z + dz })))
    .filter((cell) => inZone(ZONES.dune7, cell.x, cell.z));
}

/** The cells of Dune 7 to map, row after row: their index is the one kept in `Survey.mapped`. */
export const DUNE_CELLS = gridOfDune();

/** Where a drone takes off: on the helisurface, facing Dune 7. */
export const LAUNCH = {
  x: ZONES.helisurface.x,
  z: ZONES.helisurface.z,
  heading: Math.atan2(ZONES.dune7.z - ZONES.helisurface.z, ZONES.dune7.x - ZONES.helisurface.x),
} as const;

/** The survey drone as the screens show it. Seen from above, a camera yaw of `-heading - π/2` looks forward. */
export interface SurveyDrone {
  readonly machine: MachineId;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly autopilot: boolean;
}

function flying(state: MissionState, id: MachineId): boolean {
  return state.machines[id].deployed && state.machines[id].status !== "down";
}

/** The survey drone: drone 1 when it flies, else drone 2 when it flies, else none. A new flight is on the helisurface. */
export function surveyDrone(state: MissionState): SurveyDrone | null {
  const machine = (["drone1", "drone2"] as const).find((id) => flying(state, id));
  if (!machine) {
    return null;
  }
  const { survey } = state;
  if (survey.drone !== machine) {
    return { machine, ...LAUNCH, autopilot: false };
  }
  return { machine, x: survey.x, z: survey.z, heading: survey.heading, autopilot: survey.autopilot };
}

/** Every cell of Dune 7 and whether it is mapped, for the map TV. */
export function surveyCells({ survey }: MissionState): readonly (Cell & { readonly mapped: boolean })[] {
  return DUNE_CELLS.map((cell, index) => ({ ...cell, mapped: survey.mapped.includes(index) }));
}

/** Share of the cells of Dune 7 mapped, from 0 to 1. */
export function mappedShare({ survey }: MissionState): number {
  return survey.mapped.length / DUNE_CELLS.length;
}

/** Sets the stick from an order of the explorer, who takes the drone back from MIRA at once. */
export function steer(state: MissionState, turn: Stick, thrust: Stick): MissionState {
  return { ...state, survey: { ...state.survey, turn, thrust, idle: 0, autopilot: false } };
}

/** Angle from -π to π. */
function wrap(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function nearestUnmapped(survey: Survey): Cell | null {
  const distance = (cell: Cell): number => Math.hypot(cell.x - survey.x, cell.z - survey.z);
  return DUNE_CELLS.filter((_, index) => !survey.mapped.includes(index)).reduce<Cell | null>(
    (best, cell) => (best && distance(best) <= distance(cell) ? best : cell),
    null,
  );
}

function mapUnder(survey: Survey): readonly number[] {
  const seen = DUNE_CELLS.flatMap((cell, index) =>
    Math.hypot(cell.x - survey.x, cell.z - survey.z) <= SENSOR_RANGE && !survey.mapped.includes(index) ? [index] : [],
  );
  return seen.length === 0 ? survey.mapped : [...survey.mapped, ...seen];
}

/** One short stretch of flight: the explorer's stick, or MIRA towards the nearest cell left once he lets go long enough. */
function fly(survey: Survey, seconds: number, speed: number, delay: number): Survey {
  const neutral = survey.turn === 0 && survey.thrust === 0;
  const idle = neutral ? survey.idle + seconds : 0;
  const target = neutral && idle >= delay ? nearestUnmapped(survey) : null;
  const maxTurn = TURN_RATE * seconds;
  const turn = target
    ? clamp(wrap(Math.atan2(target.z - survey.z, target.x - survey.x) - survey.heading), -maxTurn, maxTurn)
    : survey.turn * maxTurn;
  const heading = wrap(survey.heading + turn);
  const distance = (target ? MIRA_PACE : survey.thrust) * speed * seconds;
  const x = clamp(survey.x + Math.cos(heading) * distance, PLAY_AREA.minX, PLAY_AREA.maxX);
  const z = clamp(survey.z + Math.sin(heading) * distance, PLAY_AREA.minZ, PLAY_AREA.maxZ);
  const moved = { ...survey, x, z, heading, idle, autopilot: target !== null };
  return { ...moved, mapped: mapUnder(moved) };
}

/**
 * Flies the survey drone by real seconds and maps the cells it passes over. Nothing moves while a
 * crisis is open, once the mission is over, or without a survey drone; the speed follows the pace
 * of the day's work, and MIRA flies once the stick is left neutral, sooner when the explorer is not alert.
 * A flight is forgotten as soon as its drone lands, even during a crisis, so that the next one starts
 * from the helisurface.
 */
export function flySurvey(state: MissionState, seconds: number): MissionState {
  if (state.outcome !== "running" || seconds <= 0) {
    return state;
  }
  const drone = surveyDrone(state);
  if (!drone) {
    const landed = { ...state.survey, drone: null, autopilot: false };
    return state.survey.drone === null ? state : { ...state, survey: landed };
  }
  if (state.crises.length > 0) {
    return state;
  }
  const launched = drone.machine !== state.survey.drone;
  const { x, z, heading } = drone;
  let survey: Survey = { ...state.survey, drone: drone.machine, x, z, heading, idle: launched ? 0 : state.survey.idle };
  const speed = DRONE_SPEED * workPace(state);
  const delay = vigilanceLevel(state) === "alert" ? AUTOPILOT_DELAY.alert : AUTOPILOT_DELAY.drowsy;
  const steps = Math.ceil(seconds / STEP_SECONDS);
  for (let step = 0; step < steps; step += 1) {
    survey = fly(survey, seconds / steps, speed, delay);
  }
  return { ...state, survey };
}

/** What the survey drone is doing, in a few words for the screens. */
export function surveyActivity(state: MissionState): string {
  const drone = surveyDrone(state);
  if (!drone) {
    return "AU SOL";
  }
  if (drone.autopilot) {
    return "MIRA AUX COMMANDES";
  }
  const mapped = state.survey.mapped.length;
  if (mapped === DUNE_CELLS.length) {
    return "DUNE 7 CARTOGRAPHIEE";
  }
  if (inZone(ZONES.dune7, drone.x, drone.z)) {
    return `CARTOGRAPHIE ${mapped} / ${DUNE_CELLS.length}`;
  }
  return "EN VOL VERS LA DUNE 7";
}
