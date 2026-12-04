import { workPace } from "./kit";
import type { Autopilot, MachineId, MissionState, Stick, Survey } from "./state";
import { vigilanceLevel } from "./vigilance";
import { destination } from "./sites";
import { inZone, PLAY_AREA, ZONES } from "./zones";

/** Metres a drone flies per real second, in any direction, at the full pace of the day's work. */
export const DRONE_SPEED = 3.5;
/** Radians the autopilot turns the drone per real second: a half turn takes two seconds. */
export const TURN_RATE = Math.PI / 2;
/** Share of DRONE_SPEED MIRA maps at: more carefully than the explorer. */
export const MIRA_PACE = 0.5;
/** Share of DRONE_SPEED the drone may fly at to keep up with a machine it follows: faster than any of them. */
export const FOLLOW_PACE = 1.5;
/** Metres behind a followed machine the drone keeps station: from the cruise height, its camera then sees it. */
export const FOLLOW_DISTANCE = 15;
/** Real seconds of neutral stick before MIRA takes it, while the explorer is alert, then once he is not. */
export const AUTOPILOT_DELAY = { alert: 12, drowsy: 4 } as const;
/** Heights above the sand, in metres: the lowest safe one, the one the autopilot cruises at, the ceiling. */
export const ALTITUDE = { floor: 3, cruise: 12, ceiling: 40 } as const;
/** Metres per real second the drone climbs or comes down at. */
export const CLIMB_RATE = 3;
/** Side of a cell of the grid of Dune 7, in metres. */
export const CELL_SIZE = 6;
/**
 * The camera reads the cells within a circle that grows with the height: SENSOR_SPREAD metres of radius per metre
 * of height, at most SENSOR_RANGE. Above MAPPING_CEILING the cells are too small to read and nothing is mapped.
 * At the cruise height the circle is 4.5 m wide, enough to map the dune row after row.
 */
const SENSOR_SPREAD = 0.375;
export const SENSOR_RANGE = 7.5;
export const MAPPING_CEILING = 25;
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

/** Where a drone takes off: on the helisurface, facing Dune 7, bound for the cruise height. */
export const LAUNCH = {
  x: ZONES.helisurface.x,
  z: ZONES.helisurface.z,
  heading: Math.atan2(ZONES.dune7.z - ZONES.helisurface.z, ZONES.dune7.x - ZONES.helisurface.x),
  altitude: ALTITUDE.cruise,
} as const;

/** The survey drone as the screens show it. Seen from above, a camera yaw of `-heading - π/2` looks forward. */
export interface SurveyDrone {
  readonly machine: MachineId;
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly altitude: number;
  readonly autopilot: Autopilot | null;
}

/** Where a machine is seen, in the frame of the zones, heading from +x towards +z. */
export interface Sighting {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

/**
 * Where the screens see a machine, or `null` when they do not. The routes of the machines are drawn by the view:
 * the rules only ask where a machine is to follow it.
 */
export type Sight = (machine: MachineId) => Sighting | null;

const BLIND: Sight = () => null;

/** The stick of the explorer: forward, right and up on three axes, and the turn of the heading since the last order. */
export interface StickOrder {
  readonly thrust: Stick;
  readonly strafe: Stick;
  readonly climb: Stick;
  /** Radians, positive to the right (from +x towards +z). */
  readonly yaw: number;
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
    return { machine, ...LAUNCH, autopilot: null };
  }
  const { x, z, heading, altitude, autopilot } = survey;
  return { machine, x, z, heading, altitude, autopilot };
}

/** Every cell of Dune 7 and whether it is mapped, for the map TV. */
export function surveyCells({ survey }: MissionState): readonly (Cell & { readonly mapped: boolean })[] {
  return DUNE_CELLS.map((cell, index) => ({ ...cell, mapped: survey.mapped.includes(index) }));
}

/** Share of the cells of Dune 7 mapped, from 0 to 1. */
export function mappedShare({ survey }: MissionState): number {
  return survey.mapped.length / DUNE_CELLS.length;
}

/** Angle from -π to π. */
function wrap(angle: number): number {
  return angle - 2 * Math.PI * Math.round(angle / (2 * Math.PI));
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

/**
 * Sets the stick from an order of the explorer, who takes the drone back from the autopilot at once. The heading
 * turns by the yaw of the order, at most a half turn: the mouse turns the drone directly.
 */
export function steer(state: MissionState, { thrust, strafe, climb, yaw }: StickOrder): MissionState {
  const turn = Number.isFinite(yaw) ? clamp(yaw, -Math.PI, Math.PI) : 0;
  const heading = wrap(state.survey.heading + turn);
  return { ...state, survey: { ...state.survey, thrust, strafe, climb, heading, idle: 0, autopilot: null } };
}

/** Hands the drone to the autopilot, or with `null` stops it where it is, hovering: the stick goes back to neutral. */
export function engage(state: MissionState, autopilot: Autopilot | null): MissionState {
  return { ...state, survey: { ...state.survey, thrust: 0, strafe: 0, climb: 0, idle: 0, autopilot } };
}

/** Radius of the ground the camera reads at a height above the sand, in metres: none above MAPPING_CEILING. */
export function sensorRange(altitude: number): number {
  return altitude > MAPPING_CEILING ? 0 : Math.min(SENSOR_RANGE, altitude * SENSOR_SPREAD);
}

function nearestUnmapped(survey: Survey): Cell | null {
  const distance = (cell: Cell): number => Math.hypot(cell.x - survey.x, cell.z - survey.z);
  return DUNE_CELLS.filter((_, index) => !survey.mapped.includes(index)).reduce<Cell | null>(
    (best, cell) => (best && distance(best) <= distance(cell) ? best : cell),
    null,
  );
}

function mapUnder(survey: Survey): readonly number[] {
  const range = sensorRange(survey.altitude);
  const seen = DUNE_CELLS.flatMap((cell, index) =>
    Math.hypot(cell.x - survey.x, cell.z - survey.z) <= range && !survey.mapped.includes(index) ? [index] : [],
  );
  return seen.length === 0 ? survey.mapped : [...survey.mapped, ...seen];
}

/** What a stretch of flight needs besides the survey: the speed of the day, the delay before MIRA, the followed machine. */
interface Flight {
  readonly speed: number;
  readonly delay: number;
  readonly vehicle: Sighting | null;
}

const MIRA: Autopilot = { mode: "mira" };

function inArea(x: number, z: number): { x: number; z: number } {
  return { x: clamp(x, PLAY_AREA.minX, PLAY_AREA.maxX), z: clamp(z, PLAY_AREA.minZ, PLAY_AREA.maxZ) };
}

/** The autopilot keeps the cruise height, climbing or coming down to it. */
function cruise(survey: Survey, seconds: number): number {
  const step = CLIMB_RATE * seconds;
  return survey.altitude + clamp(ALTITUDE.cruise - survey.altitude, -step, step);
}

/** The heading turned towards a point at the turn rate. */
function turnTowards(survey: Survey, point: Cell, seconds: number): number {
  const maxTurn = TURN_RATE * seconds;
  const bearing = Math.atan2(point.z - survey.z, point.x - survey.x);
  return wrap(survey.heading + clamp(wrap(bearing - survey.heading), -maxTurn, maxTurn));
}

/** The explorer's stick: forward and sideways along the heading, a diagonal no faster, up and down within the limits. */
function byHand(survey: Survey, seconds: number, speed: number): Survey {
  const { heading, thrust, strafe } = survey;
  const reach = (speed * seconds) / Math.max(1, Math.hypot(thrust, strafe));
  const x = survey.x + (Math.cos(heading) * thrust - Math.sin(heading) * strafe) * reach;
  const z = survey.z + (Math.sin(heading) * thrust + Math.cos(heading) * strafe) * reach;
  const altitude = clamp(survey.altitude + survey.climb * CLIMB_RATE * seconds, ALTITUDE.floor, ALTITUDE.ceiling);
  return { ...survey, ...inArea(x, z), altitude };
}

/** MIRA towards the nearest cell left, nose first; once none is left, she hovers and gives the stick back. */
function mapCells(survey: Survey, seconds: number, speed: number): Survey {
  const cell = nearestUnmapped(survey);
  if (!cell) {
    return { ...survey, autopilot: null };
  }
  const heading = turnTowards(survey, cell, seconds);
  const distance = MIRA_PACE * speed * seconds;
  const place = inArea(survey.x + Math.cos(heading) * distance, survey.z + Math.sin(heading) * distance);
  return { ...survey, ...place, heading, altitude: cruise(survey, seconds) };
}

/** Straight to the centre of a zone or a site at full speed, turning to face it; once there, it hovers and gives the stick back. */
function goTo(survey: Survey, zone: Cell, seconds: number, speed: number): Survey {
  const altitude = cruise(survey, seconds);
  const reach = speed * seconds;
  const gap = Math.hypot(zone.x - survey.x, zone.z - survey.z);
  if (gap <= reach) {
    return { ...survey, x: zone.x, z: zone.z, altitude, idle: 0, autopilot: null };
  }
  const heading = turnTowards(survey, zone, seconds);
  const x = survey.x + ((zone.x - survey.x) * reach) / gap;
  const z = survey.z + ((zone.z - survey.z) * reach) / gap;
  return { ...survey, x, z, heading, altitude };
}

/**
 * Keeps station FOLLOW_DISTANCE behind a machine, facing it, as fast as it needs to keep up. Without the machine
 * in sight, it hovers and gives the stick back.
 */
function follow(survey: Survey, vehicle: Sighting | null, seconds: number, speed: number): Survey {
  if (!vehicle) {
    return { ...survey, idle: 0, autopilot: null };
  }
  const stationX = vehicle.x - Math.cos(vehicle.heading) * FOLLOW_DISTANCE;
  const stationZ = vehicle.z - Math.sin(vehicle.heading) * FOLLOW_DISTANCE;
  const reach = FOLLOW_PACE * speed * seconds;
  const gap = Math.hypot(stationX - survey.x, stationZ - survey.z);
  const share = gap <= reach ? 1 : reach / gap;
  const place = inArea(survey.x + (stationX - survey.x) * share, survey.z + (stationZ - survey.z) * share);
  return { ...survey, ...place, heading: turnTowards(survey, vehicle, seconds), altitude: cruise(survey, seconds) };
}

function pilot(survey: Survey, autopilot: Autopilot, seconds: number, flight: Flight): Survey {
  switch (autopilot.mode) {
    case "goto":
      return goTo(survey, destination(autopilot.zone), seconds, flight.speed);
    case "follow":
      return follow(survey, flight.vehicle, seconds, flight.speed);
    default:
      return mapCells(survey, seconds, flight.speed);
  }
}

/** One short stretch of flight: the explorer's stick, or the autopilot, which MIRA engages once he lets go long enough. */
function fly(survey: Survey, seconds: number, flight: Flight): Survey {
  const neutral = survey.thrust === 0 && survey.strafe === 0 && survey.climb === 0;
  const idle = neutral ? survey.idle + seconds : 0;
  const autopilot = survey.autopilot ?? (neutral && idle >= flight.delay ? MIRA : null);
  const held = { ...survey, idle, autopilot };
  const moved = autopilot ? pilot(held, autopilot, seconds, flight) : byHand(held, seconds, flight.speed);
  return { ...moved, mapped: mapUnder(moved) };
}

/** The machine the autopilot follows, as seen: none once it is docked, or when it is the survey drone itself. */
function followed(state: MissionState, survey: Survey, sight: Sight): Sighting | null {
  const autopilot = survey.autopilot;
  if (autopilot?.mode !== "follow" || autopilot.machine === survey.drone) {
    return null;
  }
  return state.machines[autopilot.machine].deployed ? sight(autopilot.machine) : null;
}

/**
 * Flies the survey drone by real seconds and maps the cells it passes over, whoever flies it. Nothing moves while a
 * crisis is open, once the mission is over, or without a survey drone; the speed follows the pace of the day's
 * work, and MIRA flies once the stick is left neutral, sooner when the explorer is not alert. `sight` tells where
 * the screens see the machines, for the autopilot to follow one. A flight is forgotten as soon as its drone lands,
 * even during a crisis, so that the next one starts from the helisurface with the stick to the explorer.
 */
export function flySurvey(state: MissionState, seconds: number, sight: Sight = BLIND): MissionState {
  if (state.outcome !== "running" || seconds <= 0) {
    return state;
  }
  const drone = surveyDrone(state);
  if (!drone) {
    const landed = { ...state.survey, drone: null, autopilot: null };
    return state.survey.drone === null ? state : { ...state, survey: landed };
  }
  if (state.crises.length > 0) {
    return state;
  }
  const launched = drone.machine !== state.survey.drone;
  const { x, z, heading, altitude } = drone;
  const fresh = launched ? { idle: 0, autopilot: null } : {};
  let survey: Survey = { ...state.survey, drone: drone.machine, x, z, heading, altitude, ...fresh };
  const flight: Flight = {
    speed: DRONE_SPEED * workPace(state),
    delay: vigilanceLevel(state) === "alert" ? AUTOPILOT_DELAY.alert : AUTOPILOT_DELAY.drowsy,
    vehicle: followed(state, survey, sight),
  };
  const steps = Math.ceil(seconds / STEP_SECONDS);
  for (let step = 0; step < steps; step += 1) {
    survey = fly(survey, seconds / steps, flight);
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
    return drone.autopilot.mode === "mira" ? "MIRA AUX COMMANDES" : "AUTOPILOTE";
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
