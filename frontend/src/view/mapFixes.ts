import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { surveyDrone } from "../game/survey";
import type { Pose } from "../scene/routes";

/** A point of the ground, as x and z in metres in the frame of the outdoor scene. */
export type Spot = readonly [number, number];

/** Where a machine is on the ground and which way it faces: heading 0 looks to +Z, as for the models outdoors. */
export type Bearing = Pick<Pose, "x" | "z" | "heading">;

/** Where a machine was last seen by the camp. */
export interface Fix extends Bearing {
  /** Day and minute of the mission the fix was taken at. */
  readonly day: number;
  readonly minute: number;
  /** Its recent path, oldest first. */
  readonly trail: readonly Spot[];
}

export type Fixes = Readonly<Record<MachineId, Fix>>;

/** A trail keeps a point every few metres, and only the last ones. */
const TRAIL_STEP = 2;
const TRAIL_POINTS = 40;

/**
 * The camp hears its machines while the antenna runs and no storm blows: a device MIRA shed is on standby too,
 * and the sand of a storm cuts the radio.
 */
export function linkUp(state: MissionState): boolean {
  return !state.devices.antenna.standby && state.storm === null;
}

/**
 * Where every machine is, from the same sources as the outdoor scene: the survey drone where the explorer flies it,
 * the others where their routes took them, as `poseOf` gives it.
 */
export function machineBearings(state: MissionState, poseOf: (id: MachineId) => Pose): Readonly<Record<MachineId, Bearing>> {
  const drone = surveyDrone(state);
  const bearingOf = (id: MachineId): Bearing => {
    if (drone?.machine !== id) {
      return poseOf(id);
    }
    // The survey counts its heading from +X towards +Z; the models count it from +Z towards +X.
    return { x: drone.x, z: drone.z, heading: Math.atan2(Math.cos(drone.heading), Math.sin(drone.heading)) };
  };
  return Object.fromEntries(MACHINE_IDS.map((id) => [id, bearingOf(id)])) as Record<MachineId, Bearing>;
}

function nextFix(previous: Fix | undefined, bearing: Bearing, state: MissionState): Fix {
  const trail = previous?.trail ?? [];
  const last = trail.at(-1);
  const moved = !last || Math.hypot(bearing.x - last[0], bearing.z - last[1]) >= TRAIL_STEP;
  return {
    x: bearing.x,
    z: bearing.z,
    heading: bearing.heading,
    day: state.day,
    minute: state.minute,
    trail: moved ? [...trail, [bearing.x, bearing.z] as const].slice(-TRAIL_POINTS) : trail,
  };
}

/**
 * The fixes after a frame: the true bearings while the link is up, the last fixes kept while it is down.
 * The very first fixes are taken whatever the link, so that the map always has something to show.
 */
export function trackFixes(
  fixes: Fixes | null,
  state: MissionState,
  bearings: Readonly<Record<MachineId, Bearing>>,
): Fixes {
  if (fixes !== null && !linkUp(state)) {
    return fixes;
  }
  return Object.fromEntries(MACHINE_IDS.map((id) => [id, nextFix(fixes?.[id], bearings[id], state)])) as Record<
    MachineId,
    Fix
  >;
}
