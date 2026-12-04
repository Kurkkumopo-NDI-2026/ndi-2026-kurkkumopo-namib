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
import type { ModelName } from "./assets";
import { MOUNTED_SCREENS, type MountedScreen, type ScreenName } from "./screens";

const SEAT_NAME = "Seat_Camera";
/** The glass of the TV and Minitel models. */
const DEVICE_GLASS = "Screen";

/**
 * The device behind each picture. The wall mixes three TV models, like a post fitted out with what was at hand.
 * The dark set fills the middle column: the metal ones glare right under the light of the wall.
 */
export const SCREEN_DEVICES: Readonly<Record<MountedScreen, ModelName>> = {
  Screen_Drone: "crt-tv",
  Screen_Checklist: "television-01",
  Screen_Metrics: "television-02",
  Screen_Alerts: "crt-tv",
  Screen_Minitel: "minitel",
  Screen_Aux_1: "television-02",
  Screen_Aux_2: "television-01",
};

export type ScreenMaterials = Readonly<Record<MountedScreen, Material>>;

/** A node of a model, by name. */
export function findNode(model: Object3D, name: string): Object3D {
  const node = model.getObjectByName(name);
  if (!node) {
    throw new Error(`Model ${model.name} has no node named ${name}`);
  }
  return node;
}

/**
 * Sets the device of every monitor on its mount in the cockpit: a TV on the wall, the Minitel on the desk.
 * `pick` gives a fresh copy of a loaded model; copies share its geometry and its textures. The glass of each
 * device takes the name of its monitor, `Mount_Drone` getting `Screen_Drone`.
 */
export function mountDevices(cockpit: Object3D, pick: (model: ModelName) => Object3D): void {
  for (const name of MOUNTED_SCREENS) {
    const mount = findNode(cockpit, name.replace("Screen_", "Mount_"));
    const device = pick(SCREEN_DEVICES[name]);
    findNode(device, DEVICE_GLASS).name = name;
    mount.add(device);
  }
}

/** The glass of a monitor. */
export function findScreen(cockpit: Object3D, name: ScreenName): Mesh {
  const glass = findNode(cockpit, name);
  if (!(glass instanceof Mesh)) {
    throw new TypeError(`Cockpit node ${name} is not a mesh`);
  }
  return glass;
}

/** Puts a picture on the glass of every monitor on a mount. */
export function fitScreens(cockpit: Object3D, materials: ScreenMaterials): void {
  for (const name of MOUNTED_SCREENS) {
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
