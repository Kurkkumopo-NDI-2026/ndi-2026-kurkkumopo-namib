import { Color, type Fog, type Material, Mesh, MeshLambertMaterial, type Object3D, type Scene } from "three";
import { MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { weatherOf } from "../game/weather";
import type { ModelName } from "./assets";

/** Heat of a machine at work, of one charging on its dock, and of one broken down, cooling, from 0 to 1. */
const RUNNING = 0.9;
const CHARGING = 0.6;
const BROKEN = 0.4;
/** Heat of the sand on the coldest night and on the hottest afternoon, from its temperature in °C. */
const COLD_SAND = { celsius: 14, heat: 0.08 };
const HOT_SAND = { celsius: 70, heat: 0.42 };
/** The sky, seen cold. */
const SKY_HEAT = 0.03;
/** Heat of what warms by itself in the camp: the tent with the lab, the battery shelter, and the viper. */
const SOURCES: Partial<Record<ModelName, number>> = { "tent-lab": 0.7, battery: 0.65, viper: 0.85 };
/** The battery shelter with the generator running in it. */
const GENERATOR = 0.95;
/** What lies in the sun, warmer or cooler than the sand: the panels gain heat in the sun, the water tank stays cool. */
const SHIFTS: Partial<Record<ModelName, number>> = { "solar-array": 0.15, "water-tank": -0.06 };
/** Share of their heat that the scene keeps as the light of the sun, so that shapes still read. */
const SHADED = 0.35;
/** Name of what the thermal pass leaves as it is: the marks of Dune 7, already drawn as hot or cold. */
export const KEEP_AS_DRAWN = "DuneMarks";

function clamp01(value: number): number {
  return Math.min(1, Math.max(0, value));
}

/** Heat of the sand, from 0 to 1: warm by day, cold at night. */
export function sandHeat(mission: MissionState): number {
  const { ground } = weatherOf(mission);
  const share = (ground - COLD_SAND.celsius) / (HOT_SAND.celsius - COLD_SAND.celsius);
  return clamp01(COLD_SAND.heat + (HOT_SAND.heat - COLD_SAND.heat) * share);
}

/** Heat of a machine, from 0 to 1: hot while it runs, warm while it charges, cooling down once broken. */
export function heatOf(machine: MachineId, mission: MissionState): number {
  const { deployed, status, battery } = mission.machines[machine];
  if (status === "down") {
    return BROKEN;
  }
  if (deployed) {
    return RUNNING;
  }
  return battery < 100 ? CHARGING : sandHeat(mission) + 0.05;
}

/** Heat of something set in the camp, by its model, from 0 to 1. */
export function campHeat(model: string, mission: MissionState): number {
  if (model === "battery" && mission.camp.generatorOn) {
    return GENERATOR;
  }
  const source = SOURCES[model as ModelName];
  if (source !== undefined) {
    return source;
  }
  const sun = weatherOf(mission).sunlight;
  return clamp01(sandHeat(mission) + (SHIFTS[model as ModelName] ?? 0) * sun);
}

/** Heat of a part of the outdoor scene, by the name of what it belongs to: a machine, the sand, or the camp. */
export function heatOfPart(owner: string, mission: MissionState): number {
  const machine = MACHINE_IDS.find((id) => id === owner);
  if (machine) {
    return heatOf(machine, mission);
  }
  return owner === "Terrain" ? sandHeat(mission) : campHeat(owner, mission);
}

/** Paints a heat on a thermal material: its brightness is the heat, which the feed shader turns into colours. */
export function paintHeat(material: MeshLambertMaterial, heat: number): void {
  material.color.setScalar(heat * SHADED);
  material.emissive.setScalar(heat * (1 - SHADED));
}

/** A second look of the outdoor scene, where every part shows its heat as brightness. */
export interface Thermal {
  /** Shows the scene as drawn or as heat, for the mission as it stands. */
  show(on: boolean, mission: MissionState): void;
}

interface Part {
  readonly mesh: Mesh;
  readonly drawn: Material | Material[];
  readonly heat: MeshLambertMaterial;
}

/** The child of the scene a node belongs to. */
function ownerOf(node: Object3D, scene: Scene): Object3D {
  return node.parent === scene || node.parent === null ? node : ownerOf(node.parent, scene);
}

/**
 * Prepares the thermal look of a scene: a cheap lit material per thing that stands in it, swapped in place of
 * its own materials while the thermal mode is on. The marks of Dune 7 and what hangs on cameras stay as drawn.
 */
export function createThermal(scene: Scene): Thermal {
  const owners = new Map<Object3D, { name: string; heat: MeshLambertMaterial }>();
  const parts: Part[] = [];
  scene.traverse((node) => {
    const owner = ownerOf(node, scene);
    if (!(node instanceof Mesh) || owner.name === KEEP_AS_DRAWN || owner.type.endsWith("Camera")) {
      return;
    }
    const entry = owners.get(owner) ?? { name: owner.name, heat: new MeshLambertMaterial({ fog: false }) };
    owners.set(owner, entry);
    parts.push({ mesh: node, drawn: node.material, heat: entry.heat });
  });
  const fog = scene.fog as Fog;
  const background = scene.background as Color;
  /** The sky of the thermal look, set again on each frame as the camp repaints its background. */
  const cold = new Color();
  let wearing = false;

  return {
    show(on, mission) {
      if (on !== wearing) {
        wearing = on;
        for (const part of parts) {
          part.mesh.material = on ? part.heat : part.drawn;
        }
        scene.fog = on ? null : fog;
        scene.background = on ? cold : background;
      }
      if (on) {
        cold.setScalar(SKY_HEAT);
        for (const { name, heat } of owners.values()) {
          paintHeat(heat, heatOfPart(name, mission));
        }
      }
    },
  };
}
