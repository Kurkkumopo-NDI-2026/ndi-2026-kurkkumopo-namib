import { clearanceAt } from "../game/relief";
import type { Motion, Pose } from "./routes";
import { heightAt } from "./terrain";

/** Metres per second the model of the survey drone climbs or comes down at: a little faster than the game, to keep up. */
const CLIMB_SPEED = 4;
/** Radius around the model whose highest ground it keeps its height over, in metres: it climbs before a cliff. */
const CLEARANCE = 6;
/**
 * Past this many metres under where it should be, more than a take-off climbs and which only a rise of the ground
 * does, the model climbs faster, by CLIMB_CATCH metres per second for every metre more: smoothly, but without
 * running into a wall.
 */
const CATCH_FROM = 13;
const CLIMB_CATCH = 1.5;
/** Height above the ground under it the model never goes below. */
const FLOOR = 1;
/** Height above the sand a drone climbs to, straight up, before it moves away from its pad. */
const LIFT_OFF = 1.5;
/** How quickly the model catches up with where the game says the drone is: e-fold per 1/FOLLOW second. */
const FOLLOW = 2.5;
/** How quickly it turns to the heading of the game: quick, as the mouse turns it, smooth all the same. */
const TURN_FOLLOW = 12;
/** Farthest the model may lag behind the game position, in metres. */
const MAX_LAG = 8;
/** Radians of roll per radian per second of turn, per metre per second of sideways speed, and the steepest bank. */
const BANK = 0.35;
const SLIDE_BANK = 0.08;
const MAX_BANK = 0.45;
/** Radians of nose-down pitch per metre per second squared of forward acceleration, and per metre per second of speed. */
const TILT_PER_ACCEL = 0.08;
const TILT_PER_SPEED = 0.02;
const MAX_TILT = 0.3;
/** How quickly the attitude settles on what the motion asks: e-fold per 1/EASE second. */
const EASE = 4;
/** Height above the sand from which a drone counts as flying. */
export const AIRBORNE = 0.3;

/** How a flying machine leans as it moves: roll positive right wing down, pitch positive nose down. */
export interface Attitude {
  readonly roll: number;
  readonly pitch: number;
  /** Ground speed along the heading, in metres per second, negative when flying backwards. */
  readonly speed: number;
}

export const LEVEL: Attitude = { roll: 0, pitch: 0, speed: 0 };

/** Where the game puts the survey drone: in the frame of the zones, heading from +x towards +z, height above the sand. */
export interface SurveyPoint {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly altitude: number;
}

/** Angle from -π to π. */
function wrap(angle: number): number {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

/** Moves a value towards a target by at most `step`. */
function approach(value: number, target: number, step: number): number {
  return value + clamp(target - value, step);
}

/** The heading of the survey (from +x towards +z) as the scene counts it (0 towards +z, π/2 towards +x). */
export function sceneHeading(surveyHeading: number): number {
  return wrap(Math.PI / 2 - surveyHeading);
}

/** True when a machine is off the sand. */
export function airborne(pose: Pose): boolean {
  return pose.y - heightAt(pose.x, pose.z) > AIRBORNE;
}

/**
 * Moves the model of the survey drone for some real seconds towards where the game says it is, at the height over
 * the sand the game says. Off its pad it climbs straight up first; then it eases after the game position, so that
 * its speed builds up and dies down, never lagging more than a few metres behind, and turns quickly to its heading.
 * It keeps its height over the highest ground around it, so that it climbs before a cliff or the wall of the canyon,
 * faster when far under, and never sinks into the ground.
 */
export function followSurvey(from: Motion, goal: SurveyPoint, seconds: number): Motion {
  const ground = Math.max(clearanceAt(from.x, from.z, CLEARANCE), heightAt(goal.x, goal.z));
  const target = ground + goal.altitude;
  const rate = CLIMB_SPEED + Math.max(0, target - from.y - CATCH_FROM) * CLIMB_CATCH;
  const climbed = approach(from.y, target, rate * seconds);
  const lifted = from.y - heightAt(from.x, from.z) >= LIFT_OFF;
  const share = lifted ? 1 - Math.exp(-FOLLOW * seconds) : 0;
  const turn = lifted ? 1 - Math.exp(-TURN_FOLLOW * seconds) : 0;
  let x = from.x + (goal.x - from.x) * share;
  let z = from.z + (goal.z - from.z) * share;
  const lag = Math.hypot(goal.x - x, goal.z - z);
  if (lag > MAX_LAG) {
    x = goal.x + ((x - goal.x) * MAX_LAG) / lag;
    z = goal.z + ((z - goal.z) * MAX_LAG) / lag;
  }
  const heading = wrap(from.heading + wrap(sceneHeading(goal.heading) - from.heading) * turn);
  const y = lifted ? Math.max(climbed, Math.min(target, heightAt(x, z) + FLOOR)) : climbed;
  return { x, y, z, heading, travelled: from.travelled + Math.hypot(x - from.x, z - from.z) };
}

/**
 * The attitude of a flying machine after it moved from one pose to the next in some real seconds: it banks into
 * its turns and into a sideways slide, and dips its nose as it speeds up forward, settling smoothly rather than
 * snapping.
 */
export function stepAttitude(attitude: Attitude, before: Pose, after: Pose, seconds: number): Attitude {
  if (seconds <= 0) {
    return attitude;
  }
  const turnRate = wrap(after.heading - before.heading) / seconds;
  const [dx, dz] = [after.x - before.x, after.z - before.z];
  const speed = (dx * Math.sin(after.heading) + dz * Math.cos(after.heading)) / seconds;
  // Right of a heading of the scene: -x when it looks towards +z.
  const slide = (dz * Math.sin(after.heading) - dx * Math.cos(after.heading)) / seconds;
  const acceleration = (speed - attitude.speed) / seconds;
  const share = 1 - Math.exp(-EASE * seconds);
  const roll = clamp(-turnRate * BANK + slide * SLIDE_BANK, MAX_BANK);
  const pitch = clamp(acceleration * TILT_PER_ACCEL + speed * TILT_PER_SPEED, MAX_TILT);
  return {
    roll: attitude.roll + (roll - attitude.roll) * share,
    pitch: attitude.pitch + (pitch - attitude.pitch) * share,
    speed: attitude.speed + (speed - attitude.speed) * share,
  };
}

/** What the air does to a hovering drone at some time: a slow vertical bob and a fine vibration of the frame. */
export interface Hover {
  readonly lift: number;
  readonly roll: number;
  readonly pitch: number;
}

export const STILL: Hover = { lift: 0, roll: 0, pitch: 0 };

/** The bob and the vibration of a drone in flight at some time, different for each drone by its `phase`. */
export function hoverAt(seconds: number, phase: number): Hover {
  const t = seconds + phase;
  return {
    lift: Math.sin(t * 1.7) * 0.12 + Math.sin(t * 0.6) * 0.08,
    roll: Math.sin(t * 37) * 0.004 + Math.sin(t * 0.9) * 0.01,
    pitch: Math.sin(t * 53) * 0.003 + Math.sin(t * 1.1) * 0.008,
  };
}
