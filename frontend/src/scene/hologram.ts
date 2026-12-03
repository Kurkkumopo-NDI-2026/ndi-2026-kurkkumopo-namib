import {
  AdditiveBlending,
  Box3,
  Color,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  type Object3D,
  OrthographicCamera,
  Scene,
  Vector3,
} from "three";
import { type ModelName } from "./assets";
import { type Models, pickModel } from "./outdoor";

/** The robots shown as holograms, left to right. */
export const HOLOGRAM_MODELS: readonly ModelName[] = ["mule-qrx16", "scout-ch2019", "drone"];

const CYAN = new Color(0x6fe9ff);
const SLOT_WIDTH = 1.1;
const FILL_SIZE = 0.78;
const SPIN_SPEED = 0.7;
const SLOT_PIXELS = 116;
const HUD_MARGIN = 24;

export interface Holograms {
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly robots: readonly Object3D[];
}

export interface Rect {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

/** Turns a model into light: a faint glowing volume with bright edges. */
function toHologram(model: Object3D): Object3D {
  const fill = new MeshBasicMaterial({
    color: CYAN,
    transparent: true,
    opacity: 0.16,
    blending: AdditiveBlending,
    depthWrite: false,
  });
  const line = new LineBasicMaterial({ color: CYAN, transparent: true, opacity: 0.9 });
  const meshes: Mesh[] = [];
  model.traverse((node) => {
    if (node instanceof Mesh) {
      meshes.push(node);
    }
  });
  for (const mesh of meshes) {
    mesh.material = fill;
    mesh.add(new LineSegments(new EdgesGeometry(mesh.geometry, 25), line));
  }
  return model;
}

/** Scales and centres a model so that it fills one slot, whatever its real size. */
function fitToSlot(model: Object3D): Group {
  const bounds = new Box3().setFromObject(model);
  const size = bounds.getSize(new Vector3());
  const centre = bounds.getCenter(new Vector3());
  model.position.sub(centre);
  const pivot = new Group();
  pivot.add(model);
  pivot.scale.setScalar(FILL_SIZE / Math.max(size.x, size.y, size.z));
  return pivot;
}

/** The row of robot holograms drawn in the top left corner of the visor. */
export function buildHolograms(models: Models): Holograms {
  const scene = new Scene();
  const halfWidth = (HOLOGRAM_MODELS.length * SLOT_WIDTH) / 2;
  const camera = new OrthographicCamera(-halfWidth, halfWidth, SLOT_WIDTH / 2, -SLOT_WIDTH / 2, 0.1, 10);
  camera.position.set(0, 1.4, 4);
  camera.lookAt(0, 0, 0);

  const robots = HOLOGRAM_MODELS.map((name, index) => {
    const robot = fitToSlot(toHologram(pickModel(models, name)));
    robot.name = `Hologram_${name}`;
    robot.position.x = (index + 0.5) * SLOT_WIDTH - halfWidth;
    scene.add(robot);
    return robot;
  });
  return { scene, camera, robots };
}

/** Each robot turns on itself, with a slight flicker of the projection. */
export function spinHolograms(holograms: Holograms, seconds: number): void {
  holograms.robots.forEach((robot, index) => {
    robot.rotation.y = seconds * SPIN_SPEED + index * 0.9;
    robot.visible = Math.sin(seconds * 37 + index * 11) > -0.985;
  });
}

/** Screen area of the hologram row, in renderer pixels with the origin at the bottom left. */
export function hologramViewport(viewHeight: number): Rect {
  return {
    x: HUD_MARGIN,
    y: viewHeight - HUD_MARGIN - SLOT_PIXELS,
    width: SLOT_PIXELS * HOLOGRAM_MODELS.length,
    height: SLOT_PIXELS,
  };
}
