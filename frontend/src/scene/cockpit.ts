import { AmbientLight, type Material, Mesh, type Object3D, PointLight, Scene, Vector3 } from "three";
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

/** Puts a picture on the glass of every monitor. */
export function fitScreens(cockpit: Object3D, materials: ScreenMaterials): void {
  for (const name of SCREEN_NAMES) {
    const glass = findNode(cockpit, name);
    if (!(glass instanceof Mesh)) {
      throw new TypeError(`Cockpit node ${name} is not a mesh`);
    }
    glass.material = materials[name];
  }
}

/** Where the head of the seated player is. */
export function seatPosition(cockpit: Object3D): Vector3 {
  cockpit.updateWorldMatrix(true, true);
  return findNode(cockpit, SEAT_NAME).getWorldPosition(new Vector3());
}

/** The command post, dimly lit: a warm lamp above the desk and the cold glow of the monitor wall. */
export function buildCockpitScene(cockpit: Object3D): Scene {
  const scene = new Scene();
  const lamp = new PointLight(0xffc98a, 9, 9);
  lamp.position.set(0, 2.85, -0.6);
  const glow = new PointLight(0x6fa8ff, 7, 7);
  glow.position.set(0, 1.9, -1.5);
  scene.add(new AmbientLight(0x8fa3c0, 0.55), lamp, glow, cockpit);
  return scene;
}
