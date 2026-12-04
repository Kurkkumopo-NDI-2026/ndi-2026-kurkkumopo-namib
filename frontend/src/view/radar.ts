import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { CELL_SIZE, sensorRange, surveyCells } from "../game/survey";
import { ZONES } from "../game/zones";
import type { Pose } from "../scene/routes";
import { type Dot, type MapTone, type Shape, SHORT_NAMES } from "./mapShapes";

/** The radar inset of the drone feed: a square in pixels of the overlay, and the metres from its centre to its sides. */
export const RADAR = { left: 60, top: 318, size: 150, range: 50 } as const;
const SCALE = RADAR.size / 2 / RADAR.range;
const CENTRE: Dot = [RADAR.left + RADAR.size / 2, RADAR.top + RADAR.size / 2];
const TICK_LENGTH = 12;

/** The drone at the centre of the radar: where it is, which way it faces as the models count headings, and its height. */
export interface RadarCentre extends Pose {
  readonly machine: MachineId;
  /** Height above the sand the camera maps from, or `null` for a drone that does not map. */
  readonly altitude: number | null;
}

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Where a point of the ground falls on the radar, north up, east right; kept inside the square when `pinned`. */
function toRadar(centre: Pose, x: number, z: number, pinned = false): Dot {
  const dx = (x - centre.x) * SCALE;
  const dz = (z - centre.z) * SCALE;
  const half = RADAR.size / 2;
  return pinned
    ? [CENTRE[0] + clamp(dx, -half, half), CENTRE[1] + clamp(dz, -half, half)]
    : [CENTRE[0] + dx, CENTRE[1] + dz];
}

const circle = (at: Dot, r: number, tone: MapTone, fill: boolean, dashed = false): Shape => ({
  kind: "circle",
  x: at[0],
  y: at[1],
  r,
  tone,
  fill,
  dashed,
});

const text = (at: Dot, words: string, tone: MapTone): Shape => ({
  kind: "text",
  x: at[0],
  y: at[1],
  text: words,
  tone,
  size: 11,
  align: "center",
});

/** A heading of the scene as a tick from a point, the way the map TV draws it. */
function tick(at: Dot, heading: number, tone: MapTone): Shape {
  const tip: Dot = [at[0] + TICK_LENGTH * Math.sin(heading), at[1] + TICK_LENGTH * Math.cos(heading)];
  return { kind: "line", points: [at, tip], tone, width: 2 };
}

function cellShapes(mission: MissionState, centre: Pose): Shape[] {
  const side = CELL_SIZE * SCALE - 1;
  return surveyCells(mission).map((cell) => {
    const [x, y] = toRadar(centre, cell.x - CELL_SIZE / 2, cell.z - CELL_SIZE / 2);
    return { kind: "rect", x, y, width: side, height: side, tone: cell.mapped ? "dim" : "ink", fill: cell.mapped };
  });
}

function machineShapes(centre: RadarCentre, poseOf: (id: MachineId) => Pose): Shape[] {
  return MACHINE_IDS.filter((id) => id !== centre.machine).flatMap((id) => {
    const pose = poseOf(id);
    const at = toRadar(centre, pose.x, pose.z, true);
    return [circle(at, 3, "warning", true), text([at[0], at[1] - 9], SHORT_NAMES[id], "warning")];
  });
}

/**
 * The radar inset of the feed of a drone, north up, the drone at its centre with its heading: the zones, the cells of
 * Dune 7 bright until mapped, the ground the camera maps from its height, and the other machines, pinned to the edge
 * when far. To be painted clipped to the square of RADAR.
 */
export function radarShapes(mission: MissionState, centre: RadarCentre, poseOf: (id: MachineId) => Pose): Shape[] {
  const zones = Object.values(ZONES).flatMap((zone) => {
    const at = toRadar(centre, zone.x, zone.z);
    return [circle(at, zone.radius * SCALE, "dim", false, true)];
  });
  const range = centre.altitude === null ? 0 : sensorRange(centre.altitude);
  return [
    { kind: "rect", x: RADAR.left, y: RADAR.top, width: RADAR.size, height: RADAR.size, tone: "back", fill: true },
    ...zones,
    ...cellShapes(mission, centre),
    ...machineShapes(centre, poseOf),
    ...(range > 0 ? [circle(CENTRE, range * SCALE, "ink", false)] : []),
    tick(CENTRE, centre.heading, "ink"),
    circle(CENTRE, 4, "ink", true),
    text([CENTRE[0], RADAR.top + 9], "N", "ink"),
    text([CENTRE[0], RADAR.top + RADAR.size - 9], `${RADAR.range} M`, "dim"),
    { kind: "rect", x: RADAR.left, y: RADAR.top, width: RADAR.size, height: RADAR.size, tone: "ink", fill: false },
  ];
}
