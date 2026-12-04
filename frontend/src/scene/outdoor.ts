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
import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { CAMP_LAYOUT, groundPosition, type ModelName } from "./assets";
import { DOCKS, type Motion, type Pose, stepMotion } from "./routes";
import { SAND_TILE_METRES, sandTexture } from "./sand";
import { heightAt } from "./terrain";

const SKY = 0xe9c9a0;
const SAND = 0xd9a05b;
const TERRAIN_SIZE = 420;
const TERRAIN_CELLS = 84;
const SHADOW_REACH = 48;
/** Longest time step a frame moves the machines by, so that a hidden tab does not make them jump. */
const MAX_STEP = 0.25;
const WHEEL_RADIUS = 0.38;
/** Radians per second of the propellers of a drone in flight. */
const PROP_SPEED = 40;
/** Height above the sand from which a drone counts as flying. */
const AIRBORNE = 0.3;
/** Roll of a machine broken down out there, left askew where it stopped. */
const DOWN_TILT = 0.3;

const MACHINE_MODELS: Readonly<Record<MachineId, ModelName>> = {
  mule: "mule-qrx16",
  scout: "scout-ch2019",
  drone1: "drone",
  drone2: "drone",
};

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
  /** The model of each machine, moved around the scene. */
  readonly machines: Readonly<Record<MachineId, Object3D>>;
  readonly spinners: readonly Spinner[];
  /** Where a machine stands, as last drawn. */
  poseOf(id: MachineId): Pose;
  /** Moves what moves, to a time since start in seconds, for the mission as it stands. */
  animate(seconds: number, mission: MissionState): void;
}

/** A machine and its parts that turn as it goes. */
interface Rig {
  readonly root: Object3D;
  readonly wheels: readonly Object3D[];
  readonly props: readonly Object3D[];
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

function partsOf(root: Object3D, prefix: string): Object3D[] {
  const parts: Object3D[] = [];
  root.traverse((node) => {
    if (node.name.startsWith(prefix)) {
      parts.push(node);
    }
  });
  return parts;
}

function placeMachine(rig: Rig, motion: Motion, down: boolean, seconds: number): void {
  rig.root.position.set(motion.x, motion.y, motion.z);
  rig.root.rotation.set(0, motion.heading, down ? DOWN_TILT : 0);
  for (const wheel of rig.wheels) {
    wheel.rotation.x = motion.travelled / WHEEL_RADIUS;
  }
  const flying = motion.y - heightAt(motion.x, motion.z) > AIRBORNE;
  for (const prop of rig.props) {
    prop.rotation.y += flying ? PROP_SPEED * seconds : 0;
  }
}

/** Builds the desert camp seen by the drone, its machines docked until the first frame sends them out. */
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

  const rigs = {} as Record<MachineId, Rig>;
  const motions = {} as Record<MachineId, Motion>;
  for (const id of MACHINE_IDS) {
    const root = pickModel(models, MACHINE_MODELS[id]);
    root.name = id;
    castShadows(root);
    scene.add(root);
    rigs[id] = { root, wheels: partsOf(root, "Wheel_"), props: partsOf(root, "Prop_") };
    motions[id] = { ...DOCKS[id], travelled: 0 };
  }
  const spinners = collectSpinners(scene);
  let last = 0;

  return {
    scene,
    machines: Object.fromEntries(MACHINE_IDS.map((id) => [id, rigs[id].root])) as Record<MachineId, Object3D>,
    spinners,
    poseOf: (id) => motions[id],
    animate(seconds, mission) {
      const step = Math.min(MAX_STEP, Math.max(0, seconds - last));
      last = seconds;
      for (const { part, axis, speed } of spinners) {
        part.rotation[axis] = seconds * speed;
      }
      for (const id of MACHINE_IDS) {
        motions[id] = stepMotion(motions[id], id, mission, step);
        placeMachine(rigs[id], motions[id], mission.machines[id].status === "down", step);
      }
    },
  };
}
