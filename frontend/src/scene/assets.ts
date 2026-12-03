import { heightAt } from "./terrain";

export const MODEL_NAMES = [
  "explorer",
  "mule-qrx16",
  "scout-ch2019",
  "drone",
  "tent-lab",
  "solar-array",
  "wind-turbine",
  "antenna",
  "weather-mast",
  "water-tank",
  "battery",
  "helipad",
  "viper",
  "rock-a",
  "rock-b",
  "rock-c",
  "dead-acacia",
  "cockpit",
  "crt-tv",
  "television-01",
  "television-02",
  "minitel",
] as const;

export type ModelName = (typeof MODEL_NAMES)[number];

export interface Placement {
  readonly model: ModelName;
  readonly x: number;
  readonly z: number;
  /** Rotation around the vertical axis, in radians. */
  readonly turn: number;
  readonly scale?: number;
}

/** Where each model stands outdoors. The camp is centred on the origin. */
export const CAMP_LAYOUT: readonly Placement[] = [
  { model: "tent-lab", x: 0, z: 0, turn: 0 },
  { model: "solar-array", x: -10, z: -7, turn: 0.3 },
  { model: "battery", x: -9, z: 1, turn: 1.2 },
  { model: "wind-turbine", x: -15, z: 6, turn: 0.6 },
  { model: "wind-turbine", x: -18, z: -2, turn: 0.6 },
  { model: "antenna", x: 9, z: -9, turn: -0.5 },
  { model: "weather-mast", x: 7, z: 8, turn: 0 },
  { model: "water-tank", x: -5, z: 9, turn: -0.3 },
  { model: "helipad", x: 14, z: 5, turn: 0 },
  { model: "mule-qrx16", x: 3.5, z: 7, turn: 0.5 },
  { model: "explorer", x: 1.8, z: 7.5, turn: 0.2 },
  { model: "viper", x: 21, z: -15, turn: 1.1 },
  { model: "rock-a", x: 27, z: -19, turn: 0.4 },
  { model: "rock-b", x: 23, z: -12, turn: 2.1 },
  { model: "rock-c", x: -30, z: -22, turn: 1.3 },
  { model: "rock-a", x: -27, z: 24, turn: 2.8, scale: 1.6 },
  { model: "rock-b", x: 31, z: 22, turn: 0.2, scale: 1.4 },
  { model: "rock-c", x: 8, z: -36, turn: 0.9, scale: 0.8 },
  { model: "rock-b", x: -12, z: -30, turn: 1.7 },
  { model: "dead-acacia", x: -24, z: 15, turn: 0.3 },
  { model: "dead-acacia", x: 28, z: -27, turn: 2.2, scale: 1.2 },
  { model: "dead-acacia", x: 19, z: 28, turn: 4.1, scale: 0.9 },
];

export function modelUrl(name: ModelName): string {
  return `${import.meta.env.BASE_URL}models/${name}.glb`;
}

/** Position of a placement on the sand, as x, y (up), z. */
export function groundPosition(placement: Placement): [number, number, number] {
  return [placement.x, heightAt(placement.x, placement.z), placement.z];
}
