import { CAMP_LAYOUT, type ModelName, type Placement } from "../scene/assets";
import { VIPER } from "../scene/outdoor";
import type { Canvas } from "./canvas";
import { foreground, type Box } from "./monitor";

export interface Eye {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
  readonly range: number;
}

export interface Mark {
  readonly x: number;
  readonly z: number;
  readonly char: string;
  readonly style: string;
}

const LOOK_AHEAD = 0.3;
const CHAR_ASPECT = 1.9;
const SAND_COUNT = 900;
const SAND_SPREAD = 100;
const FRAME_INK = 66;
const RETICLE_INK = 117;

const CAMP_CHARS: Partial<Readonly<Record<ModelName, string>>> = {
  "tent-lab": "▲",
  "solar-array": "▤",
  battery: "▪",
  "wind-turbine": "*",
  antenna: "Y",
  "weather-mast": "I",
  "water-tank": "O",
  helipad: "H",
  "rock-a": "•",
  "rock-b": "•",
  "rock-c": "•",
  "dead-acacia": "♣",
};

export function campMark({ model, x, z }: Placement): Mark {
  return { x, z, char: CAMP_CHARS[model] ?? "·", style: `1;${foreground(153)}` };
}

export const CAMP_MARKS: readonly Mark[] = [
  ...CAMP_LAYOUT.map(campMark),
  { x: VIPER.x, z: VIPER.z, char: "S", style: `1;${foreground(215)}` },
];

export const SAND_MARKS: readonly Mark[] = Array.from({ length: SAND_COUNT }, (_, index) => {
  const ridge = hash(index, 3) < 0.3;
  return {
    x: hash(index, 1) * 2 * SAND_SPREAD - SAND_SPREAD,
    z: hash(index, 2) * 2 * SAND_SPREAD - SAND_SPREAD,
    char: ridge ? "˜" : "·",
    style: foreground(ridge ? 61 : 24),
  };
});

function hash(index: number, salt: number): number {
  const value = Math.sin(index * 12.9898 + salt * 78.233) * 43758.5453;
  return value - Math.floor(value);
}

export function drawGround(canvas: Canvas, box: Box, eye: Eye, marks: readonly Mark[]): void {
  const forward = { x: Math.sin(eye.heading), z: Math.cos(eye.heading) };
  const right = { x: -forward.z, z: forward.x };
  const centre = { x: eye.x + forward.x * eye.range * LOOK_AHEAD, z: eye.z + forward.z * eye.range * LOOK_AHEAD };
  const middle = { column: Math.round((box.width - 1) / 2), row: Math.round((box.height - 1) / 2) };
  const scale = { across: box.width / eye.range, down: (box.height / eye.range) * CHAR_ASPECT };
  drawCorners(canvas, box);
  for (const mark of marks) {
    const dx = mark.x - centre.x;
    const dz = mark.z - centre.z;
    const column = Math.round((box.width - 1) / 2 + (dx * right.x + dz * right.z) * scale.across);
    const row = Math.round((box.height - 1) / 2 - (dx * forward.x + dz * forward.z) * scale.down);
    if (column >= 0 && column < box.width && row >= 0 && row < box.height) {
      canvas.write(box.x + column, box.y + row, mark.char, mark.style);
    }
  }
  canvas.write(box.x + middle.column, box.y + middle.row, "┼", `1;${foreground(RETICLE_INK)}`);
}

function drawCorners(canvas: Canvas, box: Box): void {
  const style = foreground(FRAME_INK);
  const right = box.x + box.width - 2;
  const bottom = box.y + box.height - 1;
  canvas.write(box.x + 1, box.y, "┌", style);
  canvas.write(right, box.y, "┐", style);
  canvas.write(box.x + 1, bottom, "└", style);
  canvas.write(right, bottom, "┘", style);
}
