import { crackDepth, type Ground, groundAt, heightAt } from "../game/relief";
import { type Dot, FRAME, groundOf, type MapScale, type MapWindow, type Shape, WINDOWS } from "./mapDraw";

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

/** Side of a tile of the relief, in pixels: the frame is laid with the tiles its window covers. */
export const RELIEF_TILE = 64;

/** The window of a tile: the ground under its corner pixel, at the scale of its map. */
function tileWindow(scale: MapScale, column: number, row: number): MapWindow {
  const first = WINDOWS[scale];
  return {
    minX: first.minX + (column * RELIEF_TILE) / first.scale,
    minZ: first.minZ + (row * RELIEF_TILE) / first.scale,
    scale: first.scale,
  };
}

/** The heights of the ground at the corners of the blocks of a tile, row after row. */
function sampleHeights(window: MapWindow, blocks: number): Float64Array {
  const heights = new Float64Array((blocks + 1) * (blocks + 1));
  for (let row = 0; row <= blocks; row += 1) {
    for (let column = 0; column <= blocks; column += 1) {
      const [x, z] = groundOf(window, FRAME.left + column * RELIEF_BLOCK, FRAME.top + row * RELIEF_BLOCK);
      heights[row * (blocks + 1) + column] = heightAt(x, z);
    }
  }
  return heights;
}

/** The colour of a block: its ground lit by its slope, a red fissure, and brighter where a contour line crosses it. */
function blockColour(window: MapWindow, column: number, row: number, corners: readonly number[]): Rgb {
  const [here, east, south] = corners;
  const [x, z] = groundOf(window, FRAME.left + (column + 0.5) * RELIEF_BLOCK, FRAME.top + (row + 0.5) * RELIEF_BLOCK);
  const ground = groundAt(x, z);
  if (ground === "crevasses" && crackDepth(x, z) > CRACK_SHOWN) {
    return CRACK;
  }
  const metres = RELIEF_BLOCK / window.scale;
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
      const index = ((row * RELIEF_BLOCK + dy) * RELIEF_TILE + column * RELIEF_BLOCK + dx) * 4;
      pixels.set([...colour, 255], index);
    }
  }
}

function drawTile(scale: MapScale, tileColumn: number, tileRow: number): Uint8ClampedArray {
  const window = tileWindow(scale, tileColumn, tileRow);
  const blocks = RELIEF_TILE / RELIEF_BLOCK;
  const heights = sampleHeights(window, blocks);
  const pixels = new Uint8ClampedArray(RELIEF_TILE * RELIEF_TILE * 4);
  for (let row = 0; row < blocks; row += 1) {
    for (let column = 0; column < blocks; column += 1) {
      const at = row * (blocks + 1) + column;
      const corners = [heights[at], heights[at + 1], heights[at + blocks + 1]];
      paintBlock(pixels, column, row, blockColour(window, column, row, corners));
    }
  }
  return pixels;
}

const DRAWN = new Map<string, Uint8ClampedArray>();

/**
 * A tile of the relief of the ground at a scale, as RGBA pixels RELIEF_TILE a side, counted in tiles from the corner
 * of the frame as the scale first shows it: the kinds of ground in their colours, lit from the north-west, contour
 * lines every 5 m, bolder every 20 m, and the fissures of the crevasses in red. The ground never changes: each tile
 * is drawn once, when it first shows.
 */
export function reliefTile(scale: MapScale, column: number, row: number): Uint8ClampedArray {
  const key = `${scale} ${column} ${row}`;
  const drawn = DRAWN.get(key) ?? drawTile(scale, column, row);
  DRAWN.set(key, drawn);
  return drawn;
}

/** The tiles along an axis that a frame `pixels` long covers from an offset: [tile, first pixel in it, pixels shown]. */
function tileSpans(offset: number, pixels: number): (readonly [number, number, number])[] {
  const spans: [number, number, number][] = [];
  for (let tile = Math.floor(offset / RELIEF_TILE); tile * RELIEF_TILE < offset + pixels; tile += 1) {
    const from = Math.max(offset, tile * RELIEF_TILE);
    const to = Math.min(offset + pixels, (tile + 1) * RELIEF_TILE);
    spans.push([tile, from - tile * RELIEF_TILE, to - from]);
  }
  return spans;
}

/** The tiles of the relief that fill the frame at a scale, its window moved by some pixels east and south. */
export function reliefShapes(scale: MapScale, pan: Dot = [0, 0]): Shape[] {
  return tileSpans(pan[1], FRAME.height).flatMap(([row, cropY, height]) =>
    tileSpans(pan[0], FRAME.width).map(
      ([column, cropX, width]): Shape => ({
        kind: "relief",
        scale,
        column,
        row,
        x: FRAME.left + column * RELIEF_TILE - pan[0],
        y: FRAME.top + row * RELIEF_TILE - pan[1],
        cropX,
        cropY,
        width,
        height,
        tone: "back",
      }),
    ),
  );
}
