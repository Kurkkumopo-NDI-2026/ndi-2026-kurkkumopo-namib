/**
 * The relief of the territory around the camp, as pure functions of a ground position: the dune sea, a winding canyon
 * cut in a rock shelf, a field of crevasses, a rocky massif (inselberg) and a salt pan. The outdoor scene draws it,
 * and the rules ask it what kind of ground lies somewhere. Metres, in the frame of the zones: the camp on the origin,
 * east +x, north -z.
 */

/** A ground position, as x and z. */
export type Point = readonly [number, number];

/** What the ground is made of at a place: what it looks like, and whether a wheeled robot gets through. */
export type Ground = "camp" | "dunes" | "rock" | "canyonBed" | "canyonWall" | "crevasses" | "massif" | "salt";

/** The sand is flat within this radius of the camp, and the dunes reach their full height over the ramp beyond. */
const CAMP_RADIUS = 24;
const DUNE_RAMP = 30;

/**
 * The canyon: a dry river that winds from a rock shelf in the north down to the salt pan in the south-west. Its bed
 * is flat and BED_HALF wide on each side; steep walls rise to the rim at RIM_HALF, and open up over the last
 * MOUTH_LENGTH metres, where the river leaves the shelf. The bed goes down from its source to its mouth.
 */
export const CANYON = {
  path: [
    [-30, -195],
    [-60, -150],
    [-48, -108],
    [-85, -72],
    [-78, -30],
    [-105, 8],
    [-96, 48],
    [-118, 88],
    [-128, 118],
  ] as readonly Point[],
  bedHalf: 8,
  rimHalf: 15,
  mouthLength: 70,
  mouthRimHalf: 45,
  bedSource: -17,
  bedMouth: -4,
  /** The rock shelf the canyon is cut in, on each side of its course, and the metres it takes to sink under the dunes. */
  shelfHalf: 32,
  shelfFade: 20,
} as const;
const SHELF_LEVEL = 6;

/**
 * The field of crevasses: a cracked rock shelf north of Dune 7, its fissures narrow and deep enough to trap a wheel.
 * Each crack is a broken line, in metres from the centre of the field.
 */
export const CREVASSES = {
  x: 80,
  z: -125,
  radius: 42,
  fade: 18,
  level: 3,
  depth: 7,
  /** Half the width of a fissure at the surface, in metres. */
  half: 1.8,
  cracks: [
    [
      [-38, -12],
      [-20, -6],
      [-6, -14],
      [14, -8],
      [36, -16],
    ],
    [
      [-34, 10],
      [-16, 4],
      [2, 12],
      [20, 6],
      [38, 14],
    ],
    [
      [-10, -38],
      [-4, -20],
      [-12, -2],
      [-6, 18],
      [-14, 36],
    ],
    [
      [18, -34],
      [12, -18],
      [22, 2],
      [16, 22],
      [24, 34],
    ],
    [
      [-30, -28],
      [-18, -24],
      [-10, -30],
    ],
    [
      [4, 26],
      [16, 30],
      [30, 24],
    ],
  ] as readonly (readonly Point[])[],
} as const;

/**
 * The inselberg: a rock massif standing out of the sand, cliffs all round a plateau, the high point of the territory.
 * Radii in metres from its centre, before the jagged line of its edge; heights in metres.
 */
export const MASSIF = { x: 135, z: 50, top: 42, plateau: 22, cliff: 34, foot: 48, talus: 8 } as const;

/** The salt pan: a wide flat basin where the canyon dies out, an ellipse of radii rx and rz. */
export const SALT_PAN = { x: -130, z: 135, rx: 60, rz: 38, level: -4 } as const;
/** Past the ellipse, the pan fades into the dunes until this share of its radii. */
const PAN_FADE = 1.6;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

function mix(from: number, to: number, share: number): number {
  return from + (to - from) * share;
}

/** 0 up to `from`, 1 from `to`, smooth in between. */
export function smoothstep(from: number, to: number, value: number): number {
  const share = clamp01((value - from) / (to - from));
  return share * share * (3 - 2 * share);
}

/** Where a point lies against a broken line: its distance to it, and how far along the line its nearest point is. */
export interface PathPlace {
  readonly distance: number;
  readonly along: number;
}

/** Length of a broken line, in metres. */
export function pathLength(path: readonly Point[]): number {
  let total = 0;
  for (let index = 1; index < path.length; index += 1) {
    total += Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1]);
  }
  return total;
}

/** Where a point lies against one segment, measured from its start. */
function placeOnSegment(from: Point, to: Point, x: number, z: number): PathPlace {
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  const length = Math.hypot(dx, dz);
  const share = clamp01(((x - from[0]) * dx + (z - from[1]) * dz) / (length * length));
  const distance = Math.hypot(from[0] + dx * share - x, from[1] + dz * share - z);
  return { distance, along: share * length };
}

/** The nearest point of a broken line to a point: how far it is, and how far along the line. */
export function placeOnPath(path: readonly Point[], x: number, z: number): PathPlace {
  let best: PathPlace = { distance: Infinity, along: 0 };
  let start = 0;
  for (let index = 1; index < path.length; index += 1) {
    const place = placeOnSegment(path[index - 1], path[index], x, z);
    if (place.distance < best.distance) {
      best = { distance: place.distance, along: start + place.along };
    }
    start += Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1]);
  }
  return best;
}

/** The dune sea: long crests across the wind, a swell and ripples, flattened around the camp. */
export function duneHeight(x: number, z: number): number {
  const fade = clamp01((Math.hypot(x, z) - CAMP_RADIUS) / DUNE_RAMP);
  const crest = Math.pow(1 - Math.abs(Math.sin(x * 0.045 + z * 0.018)), 2.2);
  const swell = Math.sin(z * 0.09 - x * 0.03) * 2.5;
  const ripple = Math.sin(x * 0.21 + z * 0.13) * 0.5;
  return (crest * 9 + swell + ripple) * fade + fade * fade * 4;
}

/** A gentle unevenness of bare rock, a metre at most. */
function rockNoise(x: number, z: number): number {
  return Math.sin(x * 0.07) * Math.cos(z * 0.05) * 0.6 + Math.sin(x * 0.23 + z * 0.17) * 0.25;
}

const CANYON_LENGTH = pathLength(CANYON.path);

/** Farthest the canyon reaches from its course, its shelf or its open mouth, in metres. */
const CANYON_REACH = Math.max(CANYON.shelfHalf + CANYON.shelfFade, CANYON.mouthRimHalf);
const CANYON_BOX = {
  minX: Math.min(...CANYON.path.map(([x]) => x)) - CANYON_REACH,
  maxX: Math.max(...CANYON.path.map(([x]) => x)) + CANYON_REACH,
  minZ: Math.min(...CANYON.path.map(([, z]) => z)) - CANYON_REACH,
  maxZ: Math.max(...CANYON.path.map(([, z]) => z)) + CANYON_REACH,
};
const FAR: PathPlace = { distance: Infinity, along: 0 };

/** Where a point lies against the course of the canyon; out of its reach, infinitely far, without measuring. */
export function canyonPlace(x: number, z: number): PathPlace {
  const outside = x < CANYON_BOX.minX || x > CANYON_BOX.maxX || z < CANYON_BOX.minZ || z > CANYON_BOX.maxZ;
  return outside ? FAR : placeOnPath(CANYON.path, x, z);
}

/** How far the canyon has opened up at a distance along its course, from 0 in the gorge to 1 at its very end. */
function mouthShare(along: number): number {
  return smoothstep(CANYON_LENGTH - CANYON.mouthLength, CANYON_LENGTH, along);
}

function rimHalf(along: number): number {
  return mix(CANYON.rimHalf, CANYON.mouthRimHalf, mouthShare(along));
}

/** Level of the dry bed of the canyon at a distance along its course, falling from its source to its mouth. */
export function bedLevel(along: number): number {
  return mix(CANYON.bedSource, CANYON.bedMouth, along / CANYON_LENGTH);
}

/** Share of the rock shelf in the ground, from 1 along the canyon to 0 under the dunes, none at its mouth. */
function shelfWeight(place: PathPlace): number {
  const near = 1 - smoothstep(CANYON.shelfHalf, CANYON.shelfHalf + CANYON.shelfFade, place.distance);
  return near * (1 - mouthShare(place.along));
}

/** How much of the bed the ground at a distance from the course is: 1 in the bed, 0 past the rim. */
function carve(place: PathPlace): number {
  return 1 - smoothstep(CANYON.bedHalf, rimHalf(place.along), place.distance);
}

/** The shelf the canyon is cut in, then the gorge itself. */
function withCanyon(height: number, x: number, z: number, place: PathPlace): number {
  const shelf = mix(height, SHELF_LEVEL + rockNoise(x, z), shelfWeight(place));
  return mix(shelf, bedLevel(place.along), carve(place));
}

function fieldDistance(x: number, z: number): number {
  return Math.hypot(x - CREVASSES.x, z - CREVASSES.z);
}

/** Depth of the fissures at a point of the field, in metres: deepest on the line of a crack, none a little off it. */
export function crackDepth(x: number, z: number): number {
  const [localX, localZ] = [x - CREVASSES.x, z - CREVASSES.z];
  let deepest = 0;
  for (const crack of CREVASSES.cracks) {
    deepest = Math.max(deepest, 1 - placeOnPath(crack, localX, localZ).distance / CREVASSES.half);
  }
  return deepest * CREVASSES.depth;
}

/** The cracked shelf of the field of crevasses: flat bare rock, its fissures only well inside the field. */
function withCrevasses(height: number, x: number, z: number): number {
  const distance = fieldDistance(x, z);
  if (distance >= CREVASSES.radius + CREVASSES.fade) {
    return height;
  }
  const weight = 1 - smoothstep(CREVASSES.radius, CREVASSES.radius + CREVASSES.fade, distance);
  const cracks = distance < CREVASSES.radius ? crackDepth(x, z) : 0;
  return mix(height, CREVASSES.level + rockNoise(x, z), weight) - cracks;
}

/** Distance from the centre of the pan, as a share of its radii: 1 on its edge. */
function panReach(x: number, z: number): number {
  return Math.hypot((x - SALT_PAN.x) / SALT_PAN.rx, (z - SALT_PAN.z) / SALT_PAN.rz);
}

function withSaltPan(height: number, x: number, z: number): number {
  return mix(height, SALT_PAN.level, 1 - smoothstep(1, PAN_FADE, panReach(x, z)));
}

/**
 * Distance from the centre of the massif, scaled by the jagged line of its edge, so that its cliffs are not a circle.
 * The edge reaches out to MOST_JAG times its radii.
 */
const MOST_JAG = 1.21;

function massifReach(x: number, z: number): number {
  const distance = Math.hypot(x - MASSIF.x, z - MASSIF.z);
  if (distance > MASSIF.foot * MOST_JAG) {
    // Past the farthest the jagged edge reaches: the true reach is beyond the foot all the same.
    return distance;
  }
  const angle = Math.atan2(z - MASSIF.z, x - MASSIF.x);
  return distance / (1 + 0.14 * Math.sin(3 * angle + 0.4) + 0.07 * Math.sin(7 * angle + 1.3));
}

/** Height of the massif at a scaled distance from its centre: a domed plateau, cliffs, a talus, then nothing. */
export function massifHeight(reach: number): number {
  if (reach < MASSIF.plateau) {
    return MASSIF.top + 2 * (1 - reach / MASSIF.plateau);
  }
  if (reach < MASSIF.cliff) {
    return mix(MASSIF.top, MASSIF.talus, smoothstep(MASSIF.plateau, MASSIF.cliff, reach));
  }
  return MASSIF.talus * (1 - clamp01((reach - MASSIF.cliff) / (MASSIF.foot - MASSIF.cliff)));
}

/**
 * Height of the ground at a position, in metres: the dune sea, the rock shelf and its canyon, the field of crevasses,
 * the salt pan, and the massif standing out of it all. Flat around the camp.
 */
export function heightAt(x: number, z: number): number {
  const place = canyonPlace(x, z);
  const ground = withCanyon(withSaltPan(withCrevasses(duneHeight(x, z), x, z), x, z), x, z, place);
  const reach = massifReach(x, z);
  return reach < MASSIF.foot ? Math.max(ground, massifHeight(reach)) : ground;
}

/** True inside the canyon, its bed and its walls up to the rim. */
export function inCanyon(x: number, z: number): boolean {
  const place = canyonPlace(x, z);
  return place.distance < rimHalf(place.along);
}

/** True inside the field of crevasses. */
export function inCrevasseField(x: number, z: number): boolean {
  return fieldDistance(x, z) < CREVASSES.radius;
}

/** True on the massif, its plateau and its cliffs, the talus at their foot left out. */
export function onMassif(x: number, z: number): boolean {
  return massifReach(x, z) < MASSIF.cliff;
}

/** True on the salt pan. */
export function inSaltPan(x: number, z: number): boolean {
  return panReach(x, z) < 1;
}

/** The kind of ground of the canyon at a place of it: its bed, or its walls while they are steep, or none. */
function canyonGround(place: PathPlace): Ground | null {
  if (place.distance < CANYON.bedHalf) {
    return "canyonBed";
  }
  return place.distance < rimHalf(place.along) && mouthShare(place.along) < 0.5 ? "canyonWall" : null;
}

/** What the ground is at a position: the camp, a feature of the relief, bare rock of the shelf, or the dunes. */
export function groundAt(x: number, z: number): Ground {
  if (Math.hypot(x, z) < CAMP_RADIUS) {
    return "camp";
  }
  if (onMassif(x, z)) {
    return "massif";
  }
  const place = canyonPlace(x, z);
  const canyon = canyonGround(place);
  if (canyon) {
    return canyon;
  }
  if (inCrevasseField(x, z)) {
    return "crevasses";
  }
  if (inSaltPan(x, z)) {
    return "salt";
  }
  return shelfWeight(place) > 0.5 ? "rock" : "dunes";
}

/** Points around a place a flying drone must clear: eight on a circle of the radius, and the place itself. */
const CLEARANCE_POINTS = 8;

/**
 * The highest ground within a radius of a position: what a drone keeps its height over, so that it climbs before a
 * cliff rather than into it.
 */
export function clearanceAt(x: number, z: number, radius: number): number {
  let highest = heightAt(x, z);
  for (let point = 0; point < CLEARANCE_POINTS; point += 1) {
    const angle = (point / CLEARANCE_POINTS) * 2 * Math.PI;
    highest = Math.max(highest, heightAt(x + Math.cos(angle) * radius, z + Math.sin(angle) * radius));
  }
  return highest;
}
