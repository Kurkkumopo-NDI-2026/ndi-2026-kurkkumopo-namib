import { Euler, Quaternion, Vector3 } from "three";
import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { GIMBAL } from "../view/look";
import type { Drawn } from "./outdoor";
import type { Pose } from "./routes";
import { heightAt } from "./terrain";

/** Where the solar array and the wind turbines stand, as x and z. */
const PANELS_SPOT = [-10, -7] as const;
const TURBINES_SPOT = [-16.5, 2] as const;

/** The weather mast of the camp, as x and z, as in `CAMP_LAYOUT`, and its camera just above the anemometer. */
export const MAST_SPOT = [7, 8] as const;
export const MAST_EYE: readonly [number, number, number] = [MAST_SPOT[0], heightAt(...MAST_SPOT) + 4.6, MAST_SPOT[1]];
/** Radians per second the mast camera pans and tilts at, at most. */
const PAN_SPEED = 0.5;
const TILT_SPEED = 0.3;
/** The mast camera sweeps the camp, slowly, from the solar array to the antenna, looking past the tent. */
const SWEEP_CENTRE = -2.3;
const SWEEP_SPAN = 1.4;
const SWEEP_SPEED = 0.06;
const SWEEP_RADIUS = 13;

/** Where the camera of a drone hangs under its body, ahead of its centre, in the frame of the model. */
const MOUNT = new Vector3(0, 0.1, 0.33);
/** Below the horizon, in radians, the camera of a drone looks on its pad. */
const PAD_TILT = 0.05;
/** Height above the sand at which the camera of a drone that takes off has tilted fully down. */
const TILT_HEIGHT = 3;

/** Something that just changed in the camp: a machine that left or came back, or a spot where the camp reacted. */
export type News = { readonly machine: MachineId } | { readonly spot: readonly [number, number]; readonly name: string };

/** What changed between two frames of the mission that the camera should show, or `null` when nothing did. */
export function newsOf(before: MissionState, after: MissionState): News | null {
  const moved = MACHINE_IDS.find((id) => before.machines[id].deployed !== after.machines[id].deployed);
  if (moved) {
    return { machine: moved };
  }
  const was = before.camp;
  const is = after.camp;
  if (was.panelsFolded !== is.panelsFolded || was.panelsSanded !== is.panelsSanded) {
    return { spot: PANELS_SPOT, name: "PANNEAUX SOLAIRES" };
  }
  return was.turbinesBraked !== is.turbinesBraked || was.turbinesBroken !== is.turbinesBroken
    ? { spot: TURBINES_SPOT, name: "EOLIENNES" }
    : null;
}

/** Where a camera points: yaw as the models count headings (0 towards +z, π/2 towards +x), pitch up from level. */
export interface Gaze {
  readonly yaw: number;
  readonly pitch: number;
}

/** Where a camera is and which way it looks, ready to copy on a three.js camera. */
export interface View {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
}

/** The gaze from an eye to a point, both as x, y, z. */
export function gazeAt(eye: readonly [number, number, number], point: readonly [number, number, number]): Gaze {
  const [dx, dy, dz] = [point[0] - eye[0], point[1] - eye[1], point[2] - eye[2]];
  return { yaw: Math.atan2(dx, dz), pitch: Math.atan2(dy, Math.hypot(dx, dz)) };
}

function limit(value: number, step: number): number {
  return Math.max(-step, Math.min(step, value));
}

/** Pans and tilts the mast camera for some real seconds towards a gaze, the short way round, at its own pace. */
export function turnMast(from: Gaze, to: Gaze, seconds: number): Gaze {
  const pan = Math.atan2(Math.sin(to.yaw - from.yaw), Math.cos(to.yaw - from.yaw));
  return {
    yaw: from.yaw + limit(pan, PAN_SPEED * seconds),
    pitch: from.pitch + limit(to.pitch - from.pitch, TILT_SPEED * seconds),
  };
}

/** The point of the camp the mast camera looks at when nothing happens, as x, y, z. */
export function mastSweep(seconds: number): readonly [number, number, number] {
  const angle = SWEEP_CENTRE + Math.sin(seconds * SWEEP_SPEED) * SWEEP_SPAN;
  return [Math.cos(angle) * SWEEP_RADIUS, 1, Math.sin(angle) * SWEEP_RADIUS];
}

/** The point the mast camera should look at: what just changed, a machine wherever it is now, or else the camp. */
export function mastTarget(
  news: News | null,
  poseOf: (id: MachineId) => Drawn,
  seconds: number,
): readonly [number, number, number] {
  if (news && "machine" in news) {
    const { x, y, z } = poseOf(news.machine);
    return [x, y + 0.5, z];
  }
  return news ? [news.spot[0], 1, news.spot[1]] : mastSweep(seconds);
}

/** A camera looking along an aim: three.js cameras look down their -z, hence the half turn. */
function lookAlong(aim: Gaze): Quaternion {
  return new Quaternion().setFromEuler(new Euler(aim.pitch, aim.yaw + Math.PI, 0, "YXZ"));
}

/** The view of the mast camera with some gaze. */
export function mastView(aim: Gaze): View {
  return { position: new Vector3(...MAST_EYE), quaternion: lookAlong(aim) };
}

/**
 * How far down the camera of a drone looks at some height above the sand: level on its pad, then as its gimbal is
 * set once up, 35° unless told otherwise.
 */
export function gimbalTilt(height: number, tilt: number = GIMBAL.home): number {
  const share = Math.min(1, Math.max(0, height / TILT_HEIGHT));
  return PAD_TILT + (tilt - PAD_TILT) * share;
}

/**
 * The view of the camera carried under the nose of a drone, on a stabilised gimbal: it goes where the drone goes
 * and turns with its heading, but never banks nor pitches with the body, so that the horizon stays level. It looks
 * forward and down by the tilt of the gimbal. `drone` is the steady pose of the drone, without its bob and shake.
 */
export function onboardView(drone: Pose, tilt?: number): View {
  const yaw = new Quaternion().setFromEuler(new Euler(0, drone.heading, 0, "YXZ"));
  const position = MOUNT.clone().applyQuaternion(yaw).add(new Vector3(drone.x, drone.y, drone.z));
  const height = drone.y - heightAt(drone.x, drone.z);
  return { position, quaternion: lookAlong({ yaw: drone.heading, pitch: -gimbalTilt(height, tilt) }) };
}
