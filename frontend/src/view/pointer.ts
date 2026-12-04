import { destination } from "../game/sites";
import type { MissionState } from "../game/state";
import { DUNE_CELLS, type Sight, surveyDrone } from "../game/survey";
import { inZone, ZONES } from "../game/zones";
import { MACHINE_NAMES } from "./activity";
import { shout } from "./pages";

/** Where the survey drone is bound, on the ground in the frame of the zones, and its name for the feed. */
export interface Target {
  readonly x: number;
  readonly z: number;
  readonly label: string;
}

/**
 * Where the survey drone is bound: the zone or the machine of its autopilot, or else Dune 7 while cells are left
 * to map and the drone is not over it yet. None without a survey drone, or for a machine out of sight.
 */
export function pilotTarget(mission: MissionState, sight: Sight): Target | null {
  const drone = surveyDrone(mission);
  const autopilot = drone?.autopilot;
  if (autopilot?.mode === "goto") {
    const zone = destination(autopilot.zone);
    return { x: zone.x, z: zone.z, label: shout(zone.label) };
  }
  if (autopilot?.mode === "follow") {
    const seen = sight(autopilot.machine);
    return seen && { x: seen.x, z: seen.z, label: MACHINE_NAMES[autopilot.machine] };
  }
  const left = mission.survey.mapped.length < DUNE_CELLS.length;
  const { dune7 } = ZONES;
  return drone && left && !inZone(dune7, drone.x, drone.z) ? { x: dune7.x, z: dune7.z, label: "DUNE 7" } : null;
}

/** A marker of the target on the feed, in pixels of the overlay: on it when in sight, else at the edge towards it. */
export interface Pointer {
  readonly x: number;
  readonly y: number;
  /** Direction from the centre of the picture to the target, in radians, clockwise from the right as on a canvas. */
  readonly angle: number;
  readonly inside: boolean;
}

/** The box the pointer stays in, as a share of the half picture, clear of the lines at the top and the bottom. */
const EDGE = { x: 0.78, y: 0.5 } as const;

/**
 * The pointer for a target projected on the picture, at `x` and `y` from -1 to 1 with y up, `behind` when it lies
 * behind the camera: there the projection comes out mirrored. Painted on an overlay of `width` by `height` pixels.
 */
export function pointerOn(x: number, y: number, behind: boolean, width: number, height: number): Pointer {
  const [dx, dy] = behind ? [-x, -y || -1] : [x, y];
  const inside = !behind && Math.abs(dx) <= EDGE.x && Math.abs(dy) <= EDGE.y;
  const reach = inside ? 1 : Math.max(Math.abs(dx) / EDGE.x, Math.abs(dy) / EDGE.y);
  const [ex, ey] = [dx / reach, dy / reach];
  return { x: ((ex + 1) / 2) * width, y: ((1 - ey) / 2) * height, angle: Math.atan2(-dy, dx), inside };
}
