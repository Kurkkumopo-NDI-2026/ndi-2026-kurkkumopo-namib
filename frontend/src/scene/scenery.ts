import { BufferAttribute, type BufferGeometry, Float32BufferAttribute, Mesh, MeshStandardMaterial } from "three";
import { type Ground, groundAt } from "../game/relief";
import { ZONES } from "../game/zones";
import type { ModelName, Placement } from "./assets";
import { heightAt } from "./terrain";

/** Colour of the sand in the hollows, as a share of the sand colour: darker and redder, as the Namib is. */
const HOLLOW = [0.74, 0.6, 0.5] as const;
/** Colour of the sand on the crests: pale, bleached by the sun. */
const CREST = [1, 0.97, 0.9] as const;
/** Heights of the deepest hollow and of the highest crest the tint is spread over, in metres. */
const LOWEST = -2;
const HIGHEST = 14;
/** Share of light a face turned away from the sky keeps, so that the lee side of a dune reads. */
const LEE = 0.72;

/** What is strewn over the dunes, beyond the camp. */
const STREWN: readonly ModelName[] = ["rock-a", "rock-b", "rock-c", "rock-b", "dead-acacia", "rock-a", "rock-c"];
const STREWN_COUNT = 150;
/** Rocks and trees lie from the edge of the camp to the ridges. */
const NEAREST = 34;
const FARTHEST = 290;
/** Grounds kept bare: the bed and the walls of the canyon, the cliffs of the massif and the salt pan. */
const BARE: readonly Ground[] = ["canyonBed", "canyonWall", "massif", "salt"];
/** Free sand kept around every zone, in metres: nothing must stand where the machines work. */
const CLEARING = 8;

/** The ridges stand at the edge of the sand, all around, past the corners of the territory. */
const RIDGE_RADIUS = 300;
const RIDGE_STEPS = 96;
const RIDGE_FOOT = -6;
const RIDGE_ROCK = 0x5b3f35;

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Pseudo-random value from 0 to 1, the same for the same rank and salt. */
function chance(rank: number, salt: number): number {
  const value = Math.sin(rank * 127.1 + salt * 311.7) * 43758.5453;
  return value - Math.floor(value);
}

/**
 * Tint of the sand at a height, for a face whose normal rises by `up` (1 flat, 0 upright), as red, green and blue
 * shares of the sand colour: pale crests, red hollows, and a darker lee side.
 */
export function sandTint(height: number, up: number): [number, number, number] {
  const level = clamp01((height - LOWEST) / (HIGHEST - LOWEST));
  const light = LEE + (1 - LEE) * clamp01(up);
  return [0, 1, 2].map((channel) => (HOLLOW[channel] + (CREST[channel] - HOLLOW[channel]) * level) * light) as [
    number,
    number,
    number,
  ];
}

/**
 * Tint of each kind of ground that is not sand, as shares of the sand colour in linear light, above 1 where it is
 * paler than sand: dark rock for the shelf, the walls of the canyon, the massif and the crevasses, pale gravel in the
 * bed of the canyon, white salt on the pan.
 */
const GROUND_TINTS: Partial<Readonly<Record<Ground, readonly [number, number, number]>>> = {
  rock: [0.31, 0.37, 0.85],
  canyonWall: [0.17, 0.21, 0.52],
  massif: [0.17, 0.21, 0.52],
  crevasses: [0.25, 0.38, 1],
  canyonBed: [0.82, 1.1, 2],
  salt: [1.23, 2.36, 7.1],
};

/** Tint of a kind of ground at a height, for a face whose normal rises by `up`: the red sand of the dunes, or its own. */
export function groundTint(ground: Ground, height: number, up: number): [number, number, number] {
  const tint = GROUND_TINTS[ground];
  if (!tint) {
    return sandTint(height, up);
  }
  const light = LEE + (1 - LEE) * clamp01(up);
  return [tint[0] * light, tint[1] * light, tint[2] * light];
}

/** Colours every corner of the terrain by its kind of ground, its height and its slope. The geometry needs its normals. */
export function tintTerrain(geometry: BufferGeometry): void {
  const position = geometry.getAttribute("position");
  const normal = geometry.getAttribute("normal");
  const colours = new Float32Array(position.count * 3);
  for (let i = 0; i < position.count; i += 1) {
    const ground = groundAt(position.getX(i), position.getZ(i));
    colours.set(groundTint(ground, position.getY(i), normal.getY(i)), i * 3);
  }
  geometry.setAttribute("color", new BufferAttribute(colours, 3));
}

function inClearing(x: number, z: number): boolean {
  return Object.values(ZONES).some((zone) => Math.hypot(x - zone.x, z - zone.z) < zone.radius + CLEARING);
}

/**
 * Rocks and dead trees strewn over the dunes and the rock, always the same, clear of the zones where the machines
 * work, of the canyon, of the massif and of the salt pan.
 */
export function strewn(): Placement[] {
  const placements: Placement[] = [];
  for (let rank = 0; rank < STREWN_COUNT; rank += 1) {
    const angle = chance(rank, 1) * Math.PI * 2;
    const reach = NEAREST + (FARTHEST - NEAREST) * Math.sqrt(chance(rank, 2));
    const x = Math.round(Math.cos(angle) * reach);
    const z = Math.round(Math.sin(angle) * reach);
    if (!inClearing(x, z) && !BARE.includes(groundAt(x, z))) {
      placements.push({
        model: STREWN[rank % STREWN.length],
        x,
        z,
        turn: chance(rank, 3) * Math.PI * 2,
        scale: 0.7 + chance(rank, 4) * 1.9,
      });
    }
  }
  return placements;
}

/** Height of the ridge that closes the horizon in a direction, in metres: a few massifs, each with its jagged line. */
export function ridgeHeight(angle: number): number {
  const massif = Math.pow(Math.abs(Math.sin(angle * 2.5 + 0.7)), 1.6);
  const jagged = Math.abs(Math.sin(angle * 17 + 1.3)) * 0.35 + Math.abs(Math.sin(angle * 41)) * 0.15;
  return 16 + massif * 38 * (0.6 + jagged);
}

/** Rocky ridges all around the sand, far enough to stand in the haze: they give the desert a horizon. */
export function buildRidges(): Mesh {
  const corners: number[] = [];
  const at = (step: number): [number, number, number] => {
    const angle = (step / RIDGE_STEPS) * Math.PI * 2;
    return [Math.cos(angle) * RIDGE_RADIUS, ridgeHeight(angle), Math.sin(angle) * RIDGE_RADIUS];
  };
  for (let step = 0; step < RIDGE_STEPS; step += 1) {
    const [x1, top1, z1] = at(step);
    const [x2, top2, z2] = at(step + 1);
    corners.push(x1, RIDGE_FOOT, z1, x1, top1, z1, x2, top2, z2, x1, RIDGE_FOOT, z1, x2, top2, z2, x2, RIDGE_FOOT, z2);
  }
  const mesh = new Mesh(undefined, new MeshStandardMaterial({ color: RIDGE_ROCK, roughness: 1, flatShading: true }));
  mesh.geometry.setAttribute("position", new Float32BufferAttribute(corners, 3));
  mesh.geometry.computeVertexNormals();
  mesh.name = "Ridges";
  return mesh;
}

/** Height of the sand under a strewn thing, sunk a little so that it sits in the sand. */
export function sunkIn(placement: Placement): number {
  return heightAt(placement.x, placement.z) - 0.15 * (placement.scale ?? 1);
}
