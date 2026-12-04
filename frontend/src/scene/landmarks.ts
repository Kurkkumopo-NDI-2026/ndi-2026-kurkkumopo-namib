import {
  type BufferGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  BoxGeometry,
  Group,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  SphereGeometry,
  TorusGeometry,
} from "three";
import { SITES } from "../game/sites";
import { heightAt } from "./terrain";

/** The kinds of landmark, each made of a few simple shapes. */
export type LandmarkKind = "arch" | "balloon" | "cairn" | "tree" | "seep";

/** A landmark of the territory: what it is, where it stands on the ground and which way it is turned. */
export interface Landmark {
  readonly kind: LandmarkKind;
  readonly x: number;
  readonly z: number;
  readonly turn: number;
}

/** The landmarks, at the sites the drone discovers them at: the cairns line the old track. */
export const LANDMARKS: readonly Landmark[] = [
  { kind: "arch", x: SITES.arch.x, z: SITES.arch.z, turn: 0.6 },
  { kind: "balloon", x: SITES.wreck.x, z: SITES.wreck.z, turn: 1.9 },
  { kind: "tree", x: SITES.acacia.x, z: SITES.acacia.z, turn: 0.3 },
  { kind: "seep", x: SITES.seep.x, z: SITES.seep.z, turn: 0 },
  { kind: "cairn", x: SITES.cairns.x - 8, z: SITES.cairns.z + 6, turn: 0 },
  { kind: "cairn", x: SITES.cairns.x, z: SITES.cairns.z, turn: 1 },
  { kind: "cairn", x: SITES.cairns.x + 8, z: SITES.cairns.z - 6, turn: 2 },
];

const SANDSTONE = 0x8a4a32;
const DRY_WOOD = 0x5a4a3c;
const CANVAS = 0xe8e4da;
const GONDOLA = 0xc8641e;
const STONE = 0x6e625a;
const WET_SAND = 0x3c3226;
const REED = 0x5f7a3a;

function part(geometry: BufferGeometry, colour: number, at: readonly [number, number, number]): Mesh {
  const mesh = new Mesh(geometry, new MeshStandardMaterial({ color: colour, roughness: 1, flatShading: true }));
  mesh.position.set(...at);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** A sandstone arch carved by the wind, 8 m high, standing on two feet. */
function arch(): Object3D[] {
  const span = part(new TorusGeometry(6, 1.6, 6, 14, Math.PI), SANDSTONE, [0, 2, 0]);
  return [span, part(new BoxGeometry(3.4, 3, 3), SANDSTONE, [-6, 1, 0]), part(new BoxGeometry(3.4, 3, 3), SANDSTONE, [6, 1, 0])];
}

/** A weather balloon come down in the dunes: its envelope flattened on the sand, its gondola beside it. */
function balloon(): Object3D[] {
  const envelope = part(new SphereGeometry(3, 10, 8), CANVAS, [0, 0.5, 0]);
  envelope.scale.set(1.3, 0.3, 1);
  return [envelope, part(new BoxGeometry(1.2, 0.9, 1.2), GONDOLA, [4.5, 0.4, 1])];
}

/** A cairn: stones piled smaller and smaller. */
function cairn(): Object3D[] {
  return [0.9, 0.7, 0.5, 0.35].map((size, rank) =>
    part(new DodecahedronGeometry(size), STONE, [0, 0.6 + rank * 0.9 - rank * rank * 0.1, 0]),
  );
}

/** A dead acacia: a leaning trunk and three bare branches. */
function tree(): Object3D[] {
  const trunk = part(new CylinderGeometry(0.25, 0.4, 3.5, 6), DRY_WOOD, [0, 1.75, 0]);
  const branches = [-0.9, 0.2, 1.1].map((lean, rank) => {
    const branch = part(new CylinderGeometry(0.08, 0.16, 2.6, 5), DRY_WOOD, [lean * 0.8, 3.6 + rank * 0.2, 0]);
    branch.rotation.z = -lean * 0.8;
    return branch;
  });
  return [trunk, ...branches];
}

/** A water seep at the foot of the wall: a patch of dark wet sand and a few reeds. */
function seep(): Object3D[] {
  const patch = part(new CircleGeometry(4, 12), WET_SAND, [0, 0.05, 0]);
  patch.rotation.x = -Math.PI / 2;
  const reeds = [-1.5, 0.4, 1.8].map((dx, rank) => part(new ConeGeometry(0.4, 1.6, 5), REED, [dx, 0.8, rank - 1]));
  return [patch, ...reeds];
}

const BUILDERS: Readonly<Record<LandmarkKind, () => Object3D[]>> = { arch, balloon, cairn, tree, seep };

/** Every landmark, built of simple shapes and stood on the ground, each named after its kind. */
export function buildLandmarks(): Group {
  const group = new Group();
  group.name = "Landmarks";
  for (const { kind, x, z, turn } of LANDMARKS) {
    const landmark = new Group();
    landmark.name = `landmark-${kind}`;
    landmark.add(...BUILDERS[kind]());
    landmark.position.set(x, heightAt(x, z), z);
    landmark.rotation.y = turn;
    group.add(landmark);
  }
  return group;
}
