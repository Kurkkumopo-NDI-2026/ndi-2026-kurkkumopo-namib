import { type PerspectiveCamera, Vector3 } from "three";
import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import type { Pose } from "./routes";
import { heightAt } from "./terrain";

const ORBIT_RADIUS = 36;
const ORBIT_SPEED = 0.05;
const ALTITUDE = 30;
/** The camera follows a machine from this far behind and this high above it, looking a little ahead of it. */
const CHASE_DISTANCE = 9;
const CHASE_HEIGHT = 6;
const LEAD = 2;
/** Least height of the camera over the dunes. */
const CLEARANCE = 2;
/** How quickly the camera settles on a new shot: the share of the way left goes down by e every 1/SETTLE second. */
const SETTLE = 2;

/** Where the solar array and the wind turbines stand, as x and z. */
const PANELS_SPOT = [-10, -7] as const;
const TURBINES_SPOT = [-16.5, 2] as const;
/** A spot of the camp is shown from this far aside and this high above it. */
const SPOT_OFFSET = [7, 11, 11] as const;

/** Something that just changed in the camp: a machine that left or came back, or a spot where the camp reacted. */
export type News = { readonly machine: MachineId } | { readonly spot: readonly [number, number] };

/** What changed between two frames of the mission that the camera should show, or `null` when nothing did. */
export function newsOf(before: MissionState, after: MissionState): News | null {
  const moved = MACHINE_IDS.find((id) => before.machines[id].deployed !== after.machines[id].deployed);
  if (moved) {
    return { machine: moved };
  }
  const was = before.camp;
  const is = after.camp;
  if (was.panelsFolded !== is.panelsFolded || was.panelsSanded !== is.panelsSanded) {
    return { spot: PANELS_SPOT };
  }
  return was.turbinesBraked !== is.turbinesBraked || was.turbinesBroken !== is.turbinesBroken
    ? { spot: TURBINES_SPOT }
    : null;
}

/** Where the camera drone is and what it looks at. */
export interface Shot {
  readonly eye: Vector3;
  readonly target: Vector3;
}

/** A slow circle above the camp, never perfectly steady. */
export function campShot(seconds: number): Shot {
  const angle = 0.9 + seconds * ORBIT_SPEED;
  return {
    eye: new Vector3(Math.cos(angle) * ORBIT_RADIUS, ALTITUDE + Math.sin(seconds * 0.7) * 0.6, Math.sin(angle) * ORBIT_RADIUS),
    target: new Vector3(Math.sin(seconds * 0.31) * 1.5, 1, Math.cos(seconds * 0.23) * 1.5),
  };
}

/** Behind and above a machine, turning with it, close enough to see what it does. */
export function chaseShot(pose: Pose): Shot {
  const ahead = new Vector3(Math.sin(pose.heading), 0, Math.cos(pose.heading));
  const eye = new Vector3(pose.x, pose.y + CHASE_HEIGHT, pose.z).addScaledVector(ahead, -CHASE_DISTANCE);
  eye.y = Math.max(eye.y, heightAt(eye.x, eye.z) + CLEARANCE);
  return { eye, target: new Vector3(pose.x, pose.y + 1, pose.z).addScaledVector(ahead, LEAD) };
}

/** Close above a spot of the camp, a little aside. */
export function spotShot([x, z]: readonly [number, number]): Shot {
  const [dx, dy, dz] = SPOT_OFFSET;
  return { eye: new Vector3(x + dx, dy, z + dz), target: new Vector3(x, 1, z) };
}

/** Flies the camera drone some real seconds towards a shot, smoothly, and points it. Returns where it got to. */
export function flyDrone(camera: PerspectiveCamera, from: Shot, to: Shot, seconds: number): Shot {
  const share = 1 - Math.exp(-SETTLE * seconds);
  const shot = { eye: from.eye.clone().lerp(to.eye, share), target: from.target.clone().lerp(to.target, share) };
  camera.position.copy(shot.eye);
  camera.lookAt(shot.target);
  return shot;
}
