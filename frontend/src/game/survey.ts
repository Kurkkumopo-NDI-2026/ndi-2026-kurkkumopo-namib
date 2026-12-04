import { workPace } from "./kit";
import type { Autopilot, MachineId, MissionState, Stick, Survey } from "./state";
import { vigilanceLevel } from "./vigilance";
import { destination, type SiteId, SITES } from "./sites";
import { PLAY_AREA, ZONES } from "./zones";

/** Metres a drone flies per real second, in any direction, at the full pace of the day's work. */
export const DRONE_SPEED = 3.5;
/** Radians the autopilot turns the drone per real second: a half turn takes two seconds. */
export const TURN_RATE = Math.PI / 2;
/** Share of DRONE_SPEED MIRA flies to the views at: more carefully than the explorer. */
export const MIRA_PACE = 0.75;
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
/** Metres around a view of the canyon the drone must be within, over the ground, for its photo to show it. */
export const PHOTO_RANGE = 15;
/** Above this height, in metres, the canyon is too small in the picture for the QG to read it. */
export const MAPPING_CEILING = 25;
/** Longest stretch of real time flown in one go: a long frame is cut so that no view is flown past. */
const STEP_SECONDS = 0.1;

/** Share of PHOTO_RANGE MIRA comes within before she takes a photo: well inside the frame. */
const AUTO_FRAMING = 0.8;

/** A point of the ground, in the frame of the zones. */
export interface Cell {
  readonly x: number;
  readonly z: number;
}

/** A view of the canyon the QG needs a photo of, to draw its map: a site of the canyon, by its name on the screens. */
export interface View extends Cell {
  readonly site: SiteId;
  readonly label: string;
}

const VIEW_LABELS: readonly (readonly [SiteId, string])[] = [
  ["belvedere", "BELVEDERE"],
  ["seep", "SOURCE"],
  ["mouth", "EMBOUCHURE"],
];

/** The views of the canyon to photograph, from the nearest of the camp down to its mouth: their index is the one kept in `Survey.shots`. */
export const CANYON_VIEWS: readonly View[] = VIEW_LABELS.map(([site, label]) => ({
  site,
  label,
  x: SITES[site].x,
  z: SITES[site].z,
}));

/** Where a drone takes off: on the helisurface, facing the first view of the canyon, bound for the cruise height. */
export const LAUNCH = {
  x: ZONES.helisurface.x,
  z: ZONES.helisurface.z,
  heading: Math.atan2(CANYON_VIEWS[0].z - ZONES.helisurface.z, CANYON_VIEWS[0].x - ZONES.helisurface.x),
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

/** Every view of the canyon and whether its photo is taken, for the screens. */
export function canyonViews({ survey }: MissionState): readonly (View & { readonly shot: boolean })[] {
  return CANYON_VIEWS.map((view, index) => ({ ...view, shot: survey.shots.includes(index) }));
}

/** Share of the views of the canyon photographed, from 0 to 1. */
export function shotShare({ survey }: MissionState): number {
  return survey.shots.length / CANYON_VIEWS.length;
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

/** Metres around the drone a photo shows from a height above the sand: none above MAPPING_CEILING. */
export function photoRange(altitude: number): number {
  return altitude > MAPPING_CEILING ? 0 : PHOTO_RANGE;
}

function gap(view: Cell, from: Cell): number {
  return Math.hypot(view.x - from.x, view.z - from.z);
}

/** True when a photo from a height shows a view within a share of its range: never above the ceiling, even right over it. */
function isFramed(view: Cell, from: Cell, altitude: number, share: number): boolean {
  return altitude <= MAPPING_CEILING && gap(view, from) <= photoRange(altitude) * share;
}

/** The view left to photograph nearest to a point, or null once all are taken. */
function nearestLeft(shots: readonly number[], from: Cell): View | null {
  return CANYON_VIEWS.filter((_, index) => !shots.includes(index)).reduce<View | null>(
    (best, view) => (best && gap(best, from) <= gap(view, from) ? best : view),
    null,
  );
}

/** The view of the canyon the survey drone should photograph next: the nearest one left, or null. */
export function nextView(state: MissionState): View | null {
  const drone = surveyDrone(state);
  return nearestLeft(state.survey.shots, drone ?? LAUNCH);
}

/** The view a photo taken now would show: one left, within range of the drone, low enough; or null. */
export function viewInFrame(state: MissionState): View | null {
  const drone = surveyDrone(state);
  const view = drone ? nearestLeft(state.survey.shots, drone) : null;
  return drone && view && isFramed(view, drone, drone.altitude, 1) ? view : null;
}

function withShot(shots: readonly number[], view: View): readonly number[] {
  return [...shots, CANYON_VIEWS.indexOf(view)];
}

/** Takes a photo from the survey drone: kept when it shows a view of the canyon left to take, lost otherwise. */
export function photograph(state: MissionState): MissionState {
  const view = viewInFrame(state);
  return view ? { ...state, survey: { ...state.survey, shots: withShot(state.survey.shots, view) } } : state;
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

/**
 * MIRA towards the nearest view left, nose first, and its photo once it is in the frame; once none is left, she
 * hovers and gives the stick back.
 */
function shootViews(survey: Survey, seconds: number, speed: number): Survey {
  const view = nearestLeft(survey.shots, survey);
  if (!view) {
    return { ...survey, autopilot: null };
  }
  const altitude = cruise(survey, seconds);
  if (isFramed(view, survey, altitude, AUTO_FRAMING)) {
    return { ...survey, altitude, shots: withShot(survey.shots, view) };
  }
  const heading = turnTowards(survey, view, seconds);
  const distance = MIRA_PACE * speed * seconds;
  const place = inArea(survey.x + Math.cos(heading) * distance, survey.z + Math.sin(heading) * distance);
  return { ...survey, ...place, heading, altitude };
}

/** Straight to the centre of a zone or a site at full speed, turning to face it; once there, it hovers and gives the stick back. */
function goTo(survey: Survey, zone: Cell, seconds: number, speed: number): Survey {
  const altitude = cruise(survey, seconds);
  const reach = speed * seconds;
  const left = gap(zone, survey);
  if (left <= reach) {
    return { ...survey, x: zone.x, z: zone.z, altitude, idle: 0, autopilot: null };
  }
  const heading = turnTowards(survey, zone, seconds);
  const x = survey.x + ((zone.x - survey.x) * reach) / left;
  const z = survey.z + ((zone.z - survey.z) * reach) / left;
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
  const left = Math.hypot(stationX - survey.x, stationZ - survey.z);
  const share = left <= reach ? 1 : reach / left;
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
      return shootViews(survey, seconds, flight.speed);
  }
}

/** One short stretch of flight: the explorer's stick, or the autopilot, which MIRA engages once he lets go long enough. */
function fly(survey: Survey, seconds: number, flight: Flight): Survey {
  const neutral = survey.thrust === 0 && survey.strafe === 0 && survey.climb === 0;
  const idle = neutral ? survey.idle + seconds : 0;
  const autopilot = survey.autopilot ?? (neutral && idle >= flight.delay ? MIRA : null);
  const held = { ...survey, idle, autopilot };
  return autopilot ? pilot(held, autopilot, seconds, flight) : byHand(held, seconds, flight.speed);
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
 * Flies the survey drone by real seconds; the photos are the explorer's, or MIRA's when she flies. Nothing moves while a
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
  const shots = state.survey.shots.length;
  if (shots === CANYON_VIEWS.length) {
    return "CANYON PHOTOGRAPHIE";
  }
  return viewInFrame(state) ? "VUE DANS LE CADRE" : `PHOTOS DU CANYON ${shots} / ${CANYON_VIEWS.length}`;
}
