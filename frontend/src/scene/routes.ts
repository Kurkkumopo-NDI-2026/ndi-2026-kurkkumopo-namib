import { expeditionPose, MULE_SPEED } from "../game/expedition";
import { type MachineId, type MachineStatus, MISSION_MINUTES_PER_SECOND, type MissionState, type Objective } from "../game/state";
import { heightAt } from "./terrain";

/** A ground position, as x and z. */
type Point = readonly [number, number];

/** Where a machine stands and which way it faces: heading 0 looks to +Z, as the models do. */
export interface Pose {
  readonly x: number;
  readonly y: number;
  readonly z: number;
  readonly heading: number;
}

/** A pose as last drawn, with the metres the machine has covered, which turn its wheels. */
export interface Motion extends Pose {
  readonly travelled: number;
}

/** Part of a trip of the mule: out to its site, at work there, back to the camp. */
export type Leg = "out" | "work" | "back";

/** A trip of the mule, driven again and again: out along `out`, round `work`, back along `out` reversed. */
interface Trip {
  readonly out: readonly Point[];
  readonly work: readonly Point[];
}

export const FLYERS: readonly MachineId[] = ["drone1", "drone2"];
/** Height the drones cruise at, above the highest dunes. */
const CRUISE = 20;
/** Within this distance of its pad, a drone comes straight down. */
const LANDING_RADIUS = 1.5;
/** Metres per second a broken down drone falls at. */
const FALL_SPEED = 4;
/** Radians per second a machine turns at. */
const TURN_SPEED = 3;
/** Metres per real second along the rounds and the sweeps; a trip to a site goes instead as the work goes. */
const ROUTE_SPEEDS: Readonly<Record<MachineId, number>> = { mule: 2.5, scout: 3, drone1: 4.5, drone2: 4.5 };
/** A machine travels faster than its route, so that it catches up with it once out. */
const CATCH_UP = 1.5;
/** Share of its speed a machine keeps: a degraded one crawls, a broken down one is towed home slowly. */
const PACES: Readonly<Record<MachineStatus, number>> = { ok: 1, degraded: 0.5, down: 0.35 };
const PAD_HEIGHT = 0.12;

function onSand(x: number, z: number, heading: number): Pose {
  return { x, y: heightAt(x, z), z, heading };
}

/** Where each machine waits at the camp: the robots by the tent and the batteries, the drones on their pads. */
export const DOCKS: Readonly<Record<MachineId, Pose>> = {
  mule: onSand(3.5, 7, 0.5),
  scout: onSand(-6.8, 2.6, 1.6),
  drone1: { x: 11.4, y: PAD_HEIGHT, z: 8.8, heading: 0 },
  drone2: { x: 16.6, y: PAD_HEIGHT, z: 8.8, heading: 0 },
};

/** The mule leaves the camp between the tent and the weather mast. */
const GATE: Point = [5.2, 8.5];
export const TRIPS = {
  panels: { out: [GATE, [5.2, -6.8], [-5.3, -5.6]], work: [[-12.8, -3.3]] },
  samples: { out: [GATE, [6, 16], [4, 34]], work: [[8, 38], [4, 42], [0, 38]] },
  round: { out: [GATE, [5.5, 15], [26, 14]], work: [[30, 8], [34, -4], [27, -6]] },
} as const satisfies Readonly<Record<string, Trip>>;
export type TripName = keyof typeof TRIPS;

/** The scout CH2019 is programmed to circle the camp. */
const ROUND_RADIUS = 27;
/** The drones sweep the dune 7, north-west of the camp, row after row. */
const SURVEY: readonly Point[] = [
  [-46, 18],
  [-14, 18],
  [-14, 26],
  [-46, 26],
  [-46, 34],
  [-14, 34],
  [-14, 42],
  [-46, 42],
];

function spans(path: readonly Point[]): number[] {
  return path.slice(1).map(([x, z], index) => Math.hypot(x - path[index][0], z - path[index][1]));
}

function length(path: readonly Point[]): number {
  return spans(path).reduce((sum, span) => sum + span, 0);
}

/** The point at a distance along a closed path, facing along it. */
function along(path: readonly Point[], distance: number): { x: number; z: number; heading: number } {
  const loop = [...path, path[0]];
  const lengths = spans(loop);
  const starts = lengths.map((_, index) => length(loop.slice(0, index + 1)));
  const at = distance % length(loop);
  const index = starts.filter((start) => start <= at).length - 1;
  const [fromX, fromZ] = loop[index];
  const [toX, toZ] = loop[index + 1];
  const share = Math.min(1, (at - starts[index]) / lengths[index]);
  return {
    x: fromX + (toX - fromX) * share,
    z: fromZ + (toZ - fromZ) * share,
    heading: Math.atan2(toX - fromX, toZ - fromZ),
  };
}

/** Metres covered in some mission minutes at the speed of a machine on its route. */
function covered(id: MachineId, minutes: number): number {
  return (minutes / MISSION_MINUTES_PER_SECOND) * ROUTE_SPEEDS[id];
}

/** The objective of the day that sends the mule to a site, while it is not done. */
function muleObjective(mission: MissionState): Objective | undefined {
  return mission.objectives.find(({ id, day, done }) => id in TRIPS && day === mission.day && !done);
}

/** The trip of the day: to the site of the mule's objective while it is not done, a round of the dunes otherwise. */
export function muleTrip(mission: MissionState): TripName {
  return (muleObjective(mission)?.id as TripName | undefined) ?? "round";
}

function tripPath({ out, work }: Trip): Point[] {
  return [...out, ...work, ...[...out].reverse().slice(0, -1)];
}

/** Metres of a whole trip, out from the gate, at work and back to it. */
function tripLength(trip: Trip): number {
  return length([...tripPath(trip), trip.out[0]]);
}

/**
 * Metres the mule has driven on its trip. To a site, as far as the work of its objective went: it leaves the camp
 * when the work starts and is back when it is done, however long the work takes. On a round, by the mission clock.
 */
function muleDistance(mission: MissionState): number {
  const objective = muleObjective(mission);
  if (!objective) {
    return covered("mule", mission.minute);
  }
  return Math.min(objective.progress, 1) * tripLength(TRIPS[objective.id as TripName]);
}

/** Which part of its trip the mule is on. */
export function muleLeg(mission: MissionState): Leg {
  const trip = TRIPS[muleTrip(mission)];
  const way = length(trip.out);
  const total = tripLength(trip);
  const at = muleDistance(mission) % total;
  if (at < way) {
    return "out";
  }
  return at < total - way ? "work" : "back";
}

/**
 * Where a machine out at work is: the scout and the drones by the mission clock, the mule along its trip, or where
 * the rules drive it on an expedition.
 */
export function workPose(id: MachineId, mission: MissionState): Pose {
  const distance = covered(id, mission.minute);
  if (id === "scout") {
    const angle = distance / ROUND_RADIUS;
    const [cos, sin] = [Math.cos(angle), Math.sin(angle)];
    return onSand(cos * ROUND_RADIUS, sin * ROUND_RADIUS, Math.atan2(-sin, cos));
  }
  const expedition = id === "mule" ? expeditionPose(mission) : null;
  if (expedition) {
    return onSand(expedition.x, expedition.z, expedition.heading);
  }
  if (id === "mule") {
    const { x, z, heading } = along(tripPath(TRIPS[muleTrip(mission)]), muleDistance(mission));
    return onSand(x, z, heading);
  }
  const half = id === "drone2" ? length([...SURVEY, SURVEY[0]]) / 2 : 0;
  const { x, z, heading } = along(SURVEY, distance + half);
  return { x, y: CRUISE, z, heading };
}

/** Metres per real second a machine goes at: its route speed, or the speed of the mule on an expedition. */
function speedOf(id: MachineId, mission: MissionState): number {
  return id === "mule" && mission.exploration.expedition ? MULE_SPEED * MISSION_MINUTES_PER_SECOND : ROUTE_SPEEDS[id];
}

/** Turns an angle towards another by the shorter way, by at most `step`. */
function turn(from: number, to: number, step: number): number {
  const gap = Math.atan2(Math.sin(to - from), Math.cos(to - from));
  return from + Math.max(-step, Math.min(step, gap));
}

/** A drone keeps its cruise height until it is right above where it goes. */
function waypoint(from: Pose, goal: Pose, flyer: boolean): Pose {
  const far = Math.hypot(goal.x - from.x, goal.z - from.z) > LANDING_RADIUS;
  return flyer && far ? { ...goal, y: Math.max(goal.y, CRUISE) } : goal;
}

/**
 * Moves a machine for some real seconds towards where the mission wants it: its route while it is out, its dock
 * once recalled. It never jumps: it travels at its own speed, slower when degraded. A machine broken down out
 * there stops where it is, a drone falling to the sand, until it is recalled.
 */
export function stepMotion(from: Motion, id: MachineId, mission: MissionState, seconds: number): Motion {
  const { deployed, status } = mission.machines[id];
  const flyer = FLYERS.includes(id);
  if (deployed && status === "down") {
    return flyer ? { ...from, y: Math.max(heightAt(from.x, from.z), from.y - FALL_SPEED * seconds) } : from;
  }
  const goal = deployed ? workPose(id, mission) : DOCKS[id];
  const way = waypoint(from, goal, flyer);
  const step = speedOf(id, mission) * CATCH_UP * PACES[status] * seconds;
  const dx = way.x - from.x;
  const dy = flyer ? way.y - from.y : 0;
  const dz = way.z - from.z;
  const flat = Math.hypot(dx, dz);
  const share = Math.min(1, step / Math.max(Math.hypot(dx, dy, dz), Number.EPSILON));
  const facing = share === 1 || flat < Number.EPSILON ? way.heading : Math.atan2(dx, dz);
  const x = from.x + dx * share;
  const z = from.z + dz * share;
  return {
    x,
    y: flyer ? from.y + dy * share : heightAt(x, z),
    z,
    heading: turn(from.heading, facing, TURN_SPEED * seconds),
    travelled: from.travelled + flat * share,
  };
}
