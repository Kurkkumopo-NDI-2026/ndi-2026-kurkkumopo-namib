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
import { surveyDrone } from "../game/survey";
import { CAMP_LAYOUT, groundPosition, type ModelName, type Placement } from "./assets";
import { approach, lookOf, rotorSpeed, snakeAbout } from "./campLook";
import { airborne, type Attitude, followSurvey, type Hover, hoverAt, LEVEL, STILL, stepAttitude } from "./flight";
import { DOCKS, FLYERS, type Motion, type Pose, stepMotion } from "./routes";
import { SAND_TILE_METRES, sandTexture } from "./sand";
import { buildLandmarks } from "./landmarks";
import { buildPhotoMarks } from "./photoMarks";
import { buildRidges, strewn, sunkIn, tintTerrain } from "./scenery";
import { heightAt } from "./terrain";

const SKY = 0xe9c9a0;
/** Colour of the sand blown by a storm. */
const DUST = 0xb8844c;
const DAWN_SUN = 0xff9a5c;
const NOON_SUN = 0xfff4e2;
/** Glow of the sand that covers the panels after a storm, over their dark cells. */
const SANDED_PANELS = 0x8a6234;
const SAND = 0xd9a05b;
/**
 * The ground spans 640 m a side, the territory and 120 m of haze around it, in cells of 1.6 m: fine enough for the
 * walls of the canyon and the fissures of the crevasses, at 401 x 401 = 160 801 shared corners.
 */
const TERRAIN_SIZE = 640;
const TERRAIN_CELLS = 400;
const SHADOW_REACH = 48;
/** Longest time step a frame moves the machines by, so that a hidden tab does not make them jump. */
const MAX_STEP = 0.25;
const WHEEL_RADIUS = 0.38;
/** Radians per second of the propellers of a drone in flight. */
const PROP_SPEED = 40;
/** Roll of a machine broken down out there, left askew where it stopped. */
const DOWN_TILT = 0.3;
/** Tilt of the rotors once a gust broke them. */
const BROKEN_TILT = 0.35;
/** Radians per second squared the rotors gain or lose speed at, so that the brake slows them down. */
const ROTOR_EASE = 1.5;
/** The panels fold up on their hinge in about a second and a half. */
const FOLD_ANGLE = -1;
const FOLD_SECONDS = 1.5;
/** The sand of a storm closes in, and clears, in about four seconds. */
const DUST_SECONDS = 4;
/** Shifts the bob of each drone in time, so that the two never move as one. */
const HOVER_PHASES: Readonly<Record<MachineId, number>> = { mule: 0, scout: 0, drone1: 0, drone2: 10 };
/** The viper the scout finds, close to the camp, scaled up to be seen from the drone. */
export const VIPER = { x: 15, z: -12, turn: 1.1, scale: 2.5 };

const MACHINE_MODELS: Readonly<Record<MachineId, ModelName>> = {
  mule: "mule-qrx16",
  scout: "scout-ch2019",
  drone1: "drone",
  drone2: "drone",
};

/** Radians per second for each moving part, keyed by its node name in the models. */
const SPIN_SPEEDS: Readonly<Record<string, { axis: "y" | "z"; speed: number }>> = {
  Anemometer: { axis: "y", speed: 5 },
  Dish: { axis: "y", speed: 0.25 },
  Sensor: { axis: "y", speed: 1.5 },
};

/** A machine as drawn: where it is, how it leans, and its ground speed along its heading in metres per second. */
export interface Drawn extends Pose, Attitude {}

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
  /** Where a machine stands and how it leans, as last drawn. */
  poseOf(id: MachineId): Drawn;
  /** Where a machine is and which way it faces, as last drawn, without the bob and the lean of its flight. */
  steadyOf(id: MachineId): Pose;
  /** Moves what moves, to a time since start in seconds, for the mission as it stands. */
  animate(seconds: number, mission: MissionState): void;
}

/** What changes in the camp with the orders and the weather, eased from frame to frame. */
interface CampView {
  fold: number;
  dust: number;
  rotorSpeed: number;
  rotorAngle: number;
}

/** The parts of the camp that react to the mission. */
interface CampRig {
  readonly scene: Scene;
  readonly fog: Fog;
  readonly sun: DirectionalLight;
  readonly sky: HemisphereLight;
  readonly rotors: readonly Object3D[];
  readonly panels: readonly Object3D[];
  readonly panelSkins: readonly MeshStandardMaterial[];
  readonly viper: Object3D;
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

/** The shape and the tint of the ground, computed once: the territory never changes. */
let groundShape: PlaneGeometry | null = null;

function shapeGround(): PlaneGeometry {
  const geometry = new PlaneGeometry(TERRAIN_SIZE, TERRAIN_SIZE, TERRAIN_CELLS, TERRAIN_CELLS);
  geometry.rotateX(-Math.PI / 2);
  const position = geometry.getAttribute("position");
  for (let i = 0; i < position.count; i += 1) {
    position.setY(i, heightAt(position.getX(i), position.getZ(i)));
  }
  geometry.computeVertexNormals();
  tintTerrain(geometry);
  return geometry;
}

function buildTerrain(): Mesh {
  groundShape ??= shapeGround();
  const geometry = groundShape;
  const sand = sandTexture();
  sand.repeat.setScalar(TERRAIN_SIZE / SAND_TILE_METRES);
  const terrain = new Mesh(geometry, new MeshStandardMaterial({ color: SAND, map: sand, roughness: 1, vertexColors: true }));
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

/** A copy of the model of a placement, named after it and set where it stands, at a height. */
function stand(models: Models, placement: Placement, height: number): Object3D {
  const model = pickModel(models, placement.model);
  model.name = placement.model;
  model.position.set(placement.x, height, placement.z);
  model.rotation.y = placement.turn;
  model.scale.setScalar(placement.scale ?? 1);
  return model;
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

/**
 * Where the model of a machine goes for its motion: a drone in flight leans with its attitude, bobs and shakes a
 * little; a machine broken down out there is left askew.
 */
function drawnOf(motion: Motion, attitude: Attitude, hover: Hover, down: boolean): Drawn {
  const shake = airborne(motion) ? hover : STILL;
  return {
    x: motion.x,
    y: motion.y + shake.lift,
    z: motion.z,
    heading: motion.heading,
    roll: attitude.roll + shake.roll + (down ? DOWN_TILT : 0),
    pitch: attitude.pitch + shake.pitch,
    speed: attitude.speed,
  };
}

function placeMachine(rig: Rig, motion: Motion, drawn: Drawn, seconds: number): void {
  rig.root.position.set(drawn.x, drawn.y, drawn.z);
  rig.root.rotation.set(drawn.pitch, drawn.heading, drawn.roll, "YXZ");
  for (const wheel of rig.wheels) {
    wheel.rotation.x = motion.travelled / WHEEL_RADIUS;
  }
  const flying = airborne(motion);
  for (const prop of rig.props) {
    prop.rotation.y += flying ? PROP_SPEED * seconds : 0;
  }
}

/** Gives the panels materials of their own, which a storm can cover with sand. */
function ownSkins(panels: readonly Object3D[]): MeshStandardMaterial[] {
  const skins: MeshStandardMaterial[] = [];
  for (const part of panels) {
    part.traverse((node) => {
      if (node instanceof Mesh) {
        node.material = (node.material as MeshStandardMaterial).clone();
        skins.push(node.material);
      }
    });
  }
  return skins;
}

function showCamp(rig: CampRig, view: CampView, mission: MissionState, seconds: number): void {
  view.fold = approach(view.fold, mission.camp.panelsFolded ? 1 : 0, seconds / FOLD_SECONDS);
  view.dust = approach(view.dust, mission.storm ? 1 : 0, seconds / DUST_SECONDS);
  view.rotorSpeed = approach(view.rotorSpeed, rotorSpeed(mission), ROTOR_EASE * seconds);
  view.rotorAngle += view.rotorSpeed * seconds;
  for (const rotor of rig.rotors) {
    rotor.rotation.set(mission.camp.turbinesBroken ? BROKEN_TILT : 0, 0, view.rotorAngle);
  }
  for (const part of rig.panels) {
    part.rotation.x = view.fold * FOLD_ANGLE;
  }
  for (const skin of rig.panelSkins) {
    skin.emissive.set(mission.camp.panelsSanded ? SANDED_PANELS : 0x000000);
  }
  rig.viper.visible = snakeAbout(mission);

  const look = lookOf(mission.minute, view.dust);
  rig.sun.intensity = look.sun;
  rig.sun.color.lerpColors(new Color(DAWN_SUN), new Color(NOON_SUN), look.whiteness);
  rig.sun.position.set(...look.sunPosition);
  rig.sky.intensity = look.sky;
  rig.fog.near = look.fogNear;
  rig.fog.far = look.fogFar;
  rig.fog.color.lerpColors(new Color(SKY), new Color(DUST), view.dust).multiplyScalar(look.haze);
  (rig.scene.background as Color).copy(rig.fog.color);
}

/** Builds the desert camp seen by the drone, its machines docked until the first frame sends them out. */
export function buildOutdoor(models: Models): Outdoor {
  const scene = new Scene();
  const fog = new Fog(SKY, 140, 380);
  const sun = buildSun();
  const sky = new HemisphereLight(0xfff1dc, 0x9a6a3c, 1.3);
  scene.background = new Color(SKY);
  scene.fog = fog;
  const photoMarks = buildPhotoMarks();
  scene.add(sky, sun, buildTerrain(), buildRidges(), buildLandmarks(), photoMarks.group);

  for (const placement of CAMP_LAYOUT) {
    const model = stand(models, placement, groundPosition(placement)[1]);
    castShadows(model);
    scene.add(model);
  }
  scene.add(...strewn().map((placement) => stand(models, placement, sunkIn(placement))));

  const rigs = {} as Record<MachineId, Rig>;
  const motions = {} as Record<MachineId, Motion>;
  const attitudes = {} as Record<MachineId, Attitude>;
  const drawn = {} as Record<MachineId, Drawn>;
  for (const id of MACHINE_IDS) {
    const root = pickModel(models, MACHINE_MODELS[id]);
    root.name = id;
    castShadows(root);
    scene.add(root);
    rigs[id] = { root, wheels: partsOf(root, "Wheel_"), props: partsOf(root, "Prop_") };
    motions[id] = { ...DOCKS[id], travelled: 0 };
    attitudes[id] = LEVEL;
    drawn[id] = drawnOf(motions[id], LEVEL, STILL, false);
  }
  const viper = pickModel(models, "viper");
  viper.name = "viper";
  viper.position.set(VIPER.x, heightAt(VIPER.x, VIPER.z), VIPER.z);
  viper.rotation.y = VIPER.turn;
  viper.scale.setScalar(VIPER.scale);
  castShadows(viper);
  scene.add(viper);
  const panels = partsOf(scene, "Panels");
  const camp: CampRig = {
    scene,
    fog,
    sun,
    sky,
    rotors: partsOf(scene, "Rotor"),
    panels,
    panelSkins: ownSkins(panels),
    viper,
  };
  const view: CampView = { fold: 0, dust: 0, rotorSpeed: 0, rotorAngle: 0 };
  const spinners = collectSpinners(scene);
  let last = 0;

  return {
    scene,
    machines: Object.fromEntries(MACHINE_IDS.map((id) => [id, rigs[id].root])) as Record<MachineId, Object3D>,
    spinners,
    poseOf: (id) => drawn[id],
    steadyOf: (id) => motions[id],
    animate(seconds, mission) {
      const step = Math.min(MAX_STEP, Math.max(0, seconds - last));
      last = seconds;
      for (const { part, axis, speed } of spinners) {
        part.rotation[axis] = seconds * speed;
      }
      showCamp(camp, view, mission, step);
      photoMarks.show(mission);
      const survey = surveyDrone(mission);
      for (const id of MACHINE_IDS) {
        const before = motions[id];
        motions[id] = survey?.machine === id ? followSurvey(before, survey, step) : stepMotion(before, id, mission, step);
        attitudes[id] = FLYERS.includes(id) ? stepAttitude(attitudes[id], before, motions[id], step) : LEVEL;
        const hover = hoverAt(seconds, HOVER_PHASES[id]);
        drawn[id] = drawnOf(motions[id], attitudes[id], hover, mission.machines[id].status === "down");
        placeMachine(rigs[id], motions[id], drawn[id], step);
      }
    },
  };
}
