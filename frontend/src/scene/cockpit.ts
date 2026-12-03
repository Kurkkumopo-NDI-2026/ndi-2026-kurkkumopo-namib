import {
  AmbientLight,
  Box3,
  type BufferAttribute,
  type Material,
  Mesh,
  type Object3D,
  PointLight,
  Quaternion,
  Scene,
  Vector3,
} from "three";
import { SCREEN_NAMES, type ScreenName } from "./screens";

const SEAT_NAME = "Seat_Camera";

export type ScreenMaterials = Readonly<Record<ScreenName, Material>>;

function findNode(cockpit: Object3D, name: string): Object3D {
  const node = cockpit.getObjectByName(name);
  if (!node) {
    throw new Error(`Cockpit model has no node named ${name}`);
  }
  return node;
}

/** The glass of a monitor. */
export function findScreen(cockpit: Object3D, name: ScreenName): Mesh {
  const glass = findNode(cockpit, name);
  if (!(glass instanceof Mesh)) {
    throw new TypeError(`Cockpit node ${name} is not a mesh`);
  }
  return glass;
}

/** Puts a picture on the glass of every monitor. */
export function fitScreens(cockpit: Object3D, materials: ScreenMaterials): void {
  for (const name of SCREEN_NAMES) {
    findScreen(cockpit, name).material = materials[name];
  }
}

export interface Pose {
  readonly position: Vector3;
  readonly quaternion: Quaternion;
}

/**
 * Where to put a camera so that a monitor fills the view: straight in front of the glass,
 * just far enough to see all of it. `fov` is the vertical field of view, in degrees.
 */
export function facingPose(glass: Mesh, fov: number, aspect: number): Pose {
  glass.updateWorldMatrix(true, false);
  const bounds = new Box3().setFromBufferAttribute(glass.geometry.getAttribute("position") as BufferAttribute);
  const size = bounds.getSize(new Vector3()).multiply(glass.getWorldScale(new Vector3()));
  const halfTan = Math.tan((fov * Math.PI) / 360);
  const distance = Math.max(size.y / 2 / halfTan, size.x / 2 / (halfTan * aspect)) + size.z / 2;

  const quaternion = glass.getWorldQuaternion(new Quaternion());
  const outwards = new Vector3(0, 0, 1).applyQuaternion(quaternion);
  const centre = glass.localToWorld(bounds.getCenter(new Vector3()));
  return { position: centre.addScaledVector(outwards, distance), quaternion };
}

/** Where the head of the seated player is. */
export function seatPosition(cockpit: Object3D): Vector3 {
  cockpit.updateWorldMatrix(true, true);
  return findNode(cockpit, SEAT_NAME).getWorldPosition(new Vector3());
}

/** The command post, dimly lit: a warm lamp above the desk and the cold glow of the monitor wall. */
export function buildCockpitScene(cockpit: Object3D): Scene {
  const scene = new Scene();
  const lamp = new PointLight(0xffc98a, 5, 9);
  lamp.position.set(0, 2.85, -0.6);
  const glow = new PointLight(0x6fa8ff, 7, 7);
  glow.position.set(0, 1.9, -1.5);
  scene.add(new AmbientLight(0x8fa3c0, 0.28), lamp, glow, cockpit);
  return scene;
}
