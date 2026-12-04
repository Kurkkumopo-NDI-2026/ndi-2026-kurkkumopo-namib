import { crackDepth, type Ground, groundAt, heightAt } from "../game/relief";
import { FRAME, groundOf, type MapScale, WINDOWS } from "./mapDraw";

/** Side of the blocks of pixels the relief is sampled by: a sample every two pixels is sharp enough on the tube. */
export const RELIEF_BLOCK = 2;
/** Metres between two contour lines, and between two bold ones. */
export const CONTOUR_STEP = 5;
const BOLD_STEP = 20;
/** Fissures deeper than this, in metres, are drawn in red. */
const CRACK_SHOWN = 2;

type Rgb = readonly [number, number, number];

/** The colour of each kind of ground on the dark tube: green sand, amber rock, pale salt, a blue-green dry river. */
const GROUND_COLOURS: Readonly<Record<Ground, Rgb>> = {
  camp: [18, 64, 32],
  dunes: [18, 64, 32],
  rock: [72, 58, 22],
  canyonWall: [118, 82, 18],
  massif: [118, 82, 18],
  canyonBed: [30, 118, 96],
  crevasses: [84, 46, 30],
  salt: [150, 158, 146],
};
const CRACK: Rgb = [210, 52, 40];
const CONTOUR_LIFT: Rgb = [30, 60, 30];

/**
 * The light of a slope lit from high in the north-west, from 0.6 in the shade to 1.4 facing the light. The slope is
 * given by how much the ground falls per metre towards the east and towards the south.
 */
export function hillshade(east: number, south: number): number {
  const lambert = (0.7 - 0.5 * east - 0.5 * south) / Math.hypot(east, 1, south) / Math.hypot(0.5, 0.7, 0.5);
  return 0.6 + 0.8 * Math.min(1, Math.max(0, lambert));
}

/** True when a contour line, every CONTOUR_STEP metres, passes between two heights; `bold` every BOLD_STEP. */
export function crosses(from: number, to: number, step: number): boolean {
  return Math.floor(from / step) !== Math.floor(to / step);
}

/** The heights of the ground at the corners of the blocks of the frame, row after row. */
function sampleHeights(scale: MapScale, columns: number, rows: number): Float64Array {
  const heights = new Float64Array((columns + 1) * (rows + 1));
  for (let row = 0; row <= rows; row += 1) {
    for (let column = 0; column <= columns; column += 1) {
      const [x, z] = groundOf(scale, FRAME.left + column * RELIEF_BLOCK, FRAME.top + row * RELIEF_BLOCK);
      heights[row * (columns + 1) + column] = heightAt(x, z);
    }
  }
  return heights;
}

/** The colour of a block: its ground lit by its slope, a red fissure, and brighter where a contour line crosses it. */
function blockColour(scale: MapScale, column: number, row: number, corners: readonly number[]): Rgb {
  const [here, east, south] = corners;
  const [x, z] = groundOf(scale, FRAME.left + (column + 0.5) * RELIEF_BLOCK, FRAME.top + (row + 0.5) * RELIEF_BLOCK);
  const ground = groundAt(x, z);
  if (ground === "crevasses" && crackDepth(x, z) > CRACK_SHOWN) {
    return CRACK;
  }
  const metres = RELIEF_BLOCK / WINDOWS[scale].scale;
  const light = hillshade((here - east) / metres, (here - south) / metres);
  const contour = crosses(here, east, CONTOUR_STEP) || crosses(here, south, CONTOUR_STEP);
  const bold = crosses(here, east, BOLD_STEP) || crosses(here, south, BOLD_STEP);
  const lift = (contour ? 1 : 0) + (bold ? 1 : 0);
  const base = GROUND_COLOURS[ground];
  const tint = (channel: number): number => Math.min(255, base[channel] * light + CONTOUR_LIFT[channel] * lift);
  return [tint(0), tint(1), tint(2)];
}

function paintBlock(pixels: Uint8ClampedArray, column: number, row: number, colour: Rgb): void {
  for (let dy = 0; dy < RELIEF_BLOCK; dy += 1) {
    for (let dx = 0; dx < RELIEF_BLOCK; dx += 1) {
      const index = ((row * RELIEF_BLOCK + dy) * FRAME.width + column * RELIEF_BLOCK + dx) * 4;
      pixels.set([...colour, 255], index);
    }
  }
}

function drawRelief(scale: MapScale): Uint8ClampedArray {
  const columns = FRAME.width / RELIEF_BLOCK;
  const rows = FRAME.height / RELIEF_BLOCK;
  const heights = sampleHeights(scale, columns, rows);
  const pixels = new Uint8ClampedArray(FRAME.width * FRAME.height * 4);
  for (let row = 0; row < rows; row += 1) {
    for (let column = 0; column < columns; column += 1) {
      const at = row * (columns + 1) + column;
      const corners = [heights[at], heights[at + 1], heights[at + columns + 1]];
      paintBlock(pixels, column, row, blockColour(scale, column, row, corners));
    }
  }
  return pixels;
}

const DRAWN = new Map<MapScale, Uint8ClampedArray>();

/**
 * The relief of the ground under the frame at a scale, as RGBA pixels the size of the frame: the kinds of ground in
 * their colours, lit from the north-west, contour lines every 5 m, bolder every 20 m, and the fissures of the
 * crevasses in red. The ground never changes: each scale is drawn once.
 */
export function reliefPixels(scale: MapScale): Uint8ClampedArray {
  const drawn = DRAWN.get(scale) ?? drawRelief(scale);
  DRAWN.set(scale, drawn);
  return drawn;
}
