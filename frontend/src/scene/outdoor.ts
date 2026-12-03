import {
  Color,
  DirectionalLight,
  Fog,
  HemisphereLight,
  Mesh,
  MeshStandardMaterial,
  type Object3D,
  PlaneGeometry,
  Scene,
} from "three";
import { CAMP_LAYOUT, groundPosition, type ModelName } from "./assets";
import { SAND_TILE_METRES, sandTexture } from "./sand";
import { heightAt } from "./terrain";

const SKY = 0xe9c9a0;
const SAND = 0xd9a05b;
const TERRAIN_SIZE = 420;
const TERRAIN_CELLS = 84;
const PATROL_RADIUS = 27;
const PATROL_SPEED = 0.12;
const SHADOW_REACH = 48;

/** Radians per second for each moving part, keyed by its node name in the models. */
const SPIN_SPEEDS: Readonly<Record<string, { axis: "y" | "z"; speed: number }>> = {
  Rotor: { axis: "z", speed: 2.4 },
  Anemometer: { axis: "y", speed: 5 },
  Dish: { axis: "y", speed: 0.25 },
  Sensor: { axis: "y", speed: 1.5 },
};

export interface Spinner {
  readonly part: Object3D;
  readonly axis: "y" | "z";
  readonly speed: number;
}

export interface Outdoor {
  readonly scene: Scene;
  readonly scout: Object3D;
  readonly spinners: readonly Spinner[];
}

export type Models = ReadonlyMap<ModelName, Object3D>;

export function pickModel(models: Models, name: ModelName): Object3D {
  const model = models.get(name);
  if (!model) {
    throw new Error(`Model not loaded: ${name}`);
  }
  return model.clone();
}

function buildTerrain(): Mesh {
  const flat = new PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_CELLS, TERRAIN_CELLS);
  flat.rotateX(-Math.PI / 2);
  const geometry = flat.toNonIndexed();
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  }
  geometry.computeVertexNormals();
  const sand = sandTexture();
  sand.repeat.setScalar(TERRAIN_SIZE / SAND_TILE_METRES);
  const terrain = new Mesh(geometry, new MeshStandardMaterial({ color: SAND, map: sand, roughness: 1 }));
  terrain.name = "Terrain";
  terrain.receiveShadow = true;
  return terrain;
}

/** Low morning sun, casting long shadows that make the camp readable from above. */
function buildSun(): DirectionalLight {
  const sun = new DirectionalLight(0xffe2b8, 2.8);
  sun.position.set(-70, 60, 45);
  sun.castShadow = true;
  sun.shadow.mapSize.set(2048, 2048);
  const reach = sun.shadow.camera;
  reach.left = -SHADOW_REACH;
  reach.right = SHADOW_REACH;
  reach.top = SHADOW_REACH;
  reach.bottom = -SHADOW_REACH;
  reach.far = 260;
  return sun;
}

function castShadows(model: Object3D): void {
  model.traverse((node) => {
    node.castShadow = true;
    node.receiveShadow = true;
  });
}

function collectSpinners(root: Object3D): Spinner[] {
  const spinners: Spinner[] = [];
  root.traverse((node) => {
    const spin = SPIN_SPEEDS[node.name];
    if (spin) {
      spinners.push({ part: node, ...spin });
    }
  });
  return spinners;
}

/** Builds the desert camp seen by the drone. */
export function buildOutdoor(models: Models): Outdoor {
  const scene = new Scene();
  scene.background = new Color(SKY);
  scene.fog = new Fog(SKY, 90, 260);
  scene.add(new HemisphereLight(0xfff1dc, 0x9a6a3c, 1.3));
  scene.add(buildSun(), buildTerrain());

  for (const placement of CAMP_LAYOUT) {
    const model = pickModel(models, placement.model);
    model.position.set(...groundPosition(placement));
    model.rotation.y = placement.turn;
    model.scale.setScalar(placement.scale ?? 1);
    castShadows(model);
    scene.add(model);
  }

  const scout = pickModel(models, "scout-ch2019");
  castShadows(scout);
  scene.add(scout);
  const outdoor = { scene, scout, spinners: collectSpinners(scene) };
  animateOutdoor(outdoor, 0);
  return outdoor;
}

/** Moves what moves on its own: turbines, sensors, and the scout patrolling around the camp. */
export function animateOutdoor(outdoor: Outdoor, seconds: number): void {
  for (const { part, axis, speed } of outdoor.spinners) {
    part.rotation[axis] = seconds * speed;
  }
  const angle = seconds * PATROL_SPEED;
  const x = Math.cos(angle) * PATROL_RADIUS;
  const z = Math.sin(angle) * PATROL_RADIUS;
  outdoor.scout.position.set(x, heightAt(x, z), z);
  outdoor.scout.rotation.y = -angle;
}
