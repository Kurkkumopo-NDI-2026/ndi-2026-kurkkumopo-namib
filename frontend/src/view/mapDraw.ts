import { PLAY_AREA } from "../game/zones";

/** The map is drawn for a 4:3 tube, sharper than the text pages so that it reads in full view. */
export const MAP_SIZE = { width: 800, height: 600 } as const;

/** Ink of a shape: the phosphor, its dim shade, the tones of a warning and of a danger, or the dark of the tube. */
export type MapTone = "ink" | "dim" | "warning" | "danger" | "back";

/** A point of the canvas, in pixels. */
export type Dot = readonly [number, number];

/** The two scales of the map TV: the whole territory, or a zoom on the camp. */
export type MapScale = "territory" | "camp";

/** What the map is drawn with, in pixels of the canvas. */
export type Shape =
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
      readonly fill: boolean;
    }
  | {
      readonly kind: "circle";
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly tone: MapTone;
      readonly fill: boolean;
      readonly dashed: boolean;
    }
  | {
      readonly kind: "line";
      readonly points: readonly Dot[];
      readonly tone: MapTone;
      readonly width: number;
      /** Drawn in dashes: a way planned, not driven yet. */
      readonly dashed?: boolean;
    }
  | {
      readonly kind: "text";
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly tone: MapTone;
      readonly size: number;
      readonly align: "left" | "center" | "right";
    }
  | {
      readonly kind: "hatch";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
    }
  | {
      /**
       * A tile of the relief of the ground at a scale, computed once, its corner laid at a pixel of the canvas: only
       * the part of it from the crop corner, `width` by `height`, shows, the rest falling out of the frame.
       */
      readonly kind: "relief";
      readonly scale: MapScale;
      readonly column: number;
      readonly row: number;
      readonly x: number;
      readonly y: number;
      readonly cropX: number;
      readonly cropY: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
    }
  | {
      /** The shapes after it are drawn inside this rectangle only, until an `unclip`. */
      readonly kind: "clip";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
    }
  | { readonly kind: "unclip"; readonly tone: MapTone };

/** The frame of the ground on the tube, in pixels: the side panel lies to its right. */
export const FRAME = { left: 16, top: 52, width: 540, height: 448 } as const;

/** The window of the ground a scale shows: its north-west corner, in metres, and its pixels per metre. */
export interface MapWindow {
  readonly minX: number;
  readonly minZ: number;
  readonly scale: number;
}

/** Pixels per metre of the territory: the 400 m of the play area fill the height of the frame. */
const TERRITORY_SCALE = 1.1;

/**
 * The windows of the two scales, top-down, east (+X, where the sun rises) to the right, north (-Z) up. The camp one
 * holds every zone at a scale that keeps the camp from being a dot; the territory one the whole play area, centred.
 */
export const WINDOWS: Readonly<Record<MapScale, MapWindow>> = {
  camp: { minX: -62, minZ: -58, scale: 4 },
  territory: {
    minX: PLAY_AREA.minX - (FRAME.width / TERRITORY_SCALE - (PLAY_AREA.maxX - PLAY_AREA.minX)) / 2,
    minZ: PLAY_AREA.minZ - (FRAME.height / TERRITORY_SCALE - (PLAY_AREA.maxZ - PLAY_AREA.minZ)) / 2,
    scale: TERRITORY_SCALE,
  },
};

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** A scale, standing for its window as it first shows, or a window of the ground. */
export type MapWhere = MapScale | MapWindow;

function windowAt(where: MapWhere): MapWindow {
  return typeof where === "string" ? WINDOWS[where] : where;
}

/** How far, in pixels, the window of a scale may move from where it first shows along an axis, kept on the territory. */
function panRange(first: number, scale: number, low: number, high: number, pixels: number): readonly [number, number] {
  const least = Math.ceil((low - first) * scale);
  const most = Math.floor((high - first) * scale - pixels);
  return least > most ? [0, 0] : [least, most];
}

/**
 * A move of the window of a scale, in pixels of the frame, kept so that the frame does not leave the territory. A
 * scale that holds the whole territory does not move.
 */
export function clampPan(scale: MapScale, pan: Dot): Dot {
  const first = WINDOWS[scale];
  const [westmost, eastmost] = panRange(first.minX, first.scale, PLAY_AREA.minX, PLAY_AREA.maxX, FRAME.width);
  const [northmost, southmost] = panRange(first.minZ, first.scale, PLAY_AREA.minZ, PLAY_AREA.maxZ, FRAME.height);
  return [clamp(Math.round(pan[0]), westmost, eastmost), clamp(Math.round(pan[1]), northmost, southmost)];
}

/** The window of a scale moved by some pixels of the frame, east and south. */
export function windowOf(scale: MapScale, pan: Dot = [0, 0]): MapWindow {
  const first = WINDOWS[scale];
  return { minX: first.minX + pan[0] / first.scale, minZ: first.minZ + pan[1] / first.scale, scale: first.scale };
}

/** Where a point of the ground falls on the canvas through a window, inside the frame or not. */
export function projectAt(where: MapWhere, x: number, z: number): Dot {
  const window = windowAt(where);
  return [Math.round(FRAME.left + (x - window.minX) * window.scale), Math.round(FRAME.top + (z - window.minZ) * window.scale)];
}

/** Where a point of the ground falls on the map through a window, kept inside the frame so that a machine far out stays in sight. */
export function toMapAt(where: MapWhere, x: number, z: number): Dot {
  const [px, py] = projectAt(where, x, z);
  return [clamp(px, FRAME.left, FRAME.left + FRAME.width), clamp(py, FRAME.top, FRAME.top + FRAME.height)];
}

/** True when a point of the ground lies inside the frame through a window, where it is drawn true and not held at the edge. */
export function inFrame(where: MapWhere, x: number, z: number): boolean {
  const window = windowAt(where);
  const [px, py] = [(x - window.minX) * window.scale, (z - window.minZ) * window.scale];
  return px >= 0 && px <= FRAME.width && py >= 0 && py <= FRAME.height;
}

/** The point of the ground under a pixel of the frame through a window. */
export function groundOf(where: MapWhere, px: number, py: number): Dot {
  const window = windowAt(where);
  return [window.minX + (px - FRAME.left) / window.scale, window.minZ + (py - FRAME.top) / window.scale];
}

export const rect = (x: number, y: number, width: number, height: number, tone: MapTone, fill: boolean): Shape => ({
  kind: "rect",
  x,
  y,
  width,
  height,
  tone,
  fill,
});

export const circle = (x: number, y: number, r: number, tone: MapTone, fill: boolean, dashed = false): Shape => ({
  kind: "circle",
  x,
  y,
  r,
  tone,
  fill,
  dashed,
});

export const line = (points: readonly Dot[], tone: MapTone, width = 2): Shape => ({ kind: "line", points, tone, width });

export const text = (
  x: number,
  y: number,
  words: string,
  tone: MapTone,
  size: number,
  align: "left" | "center" | "right" = "left",
): Shape => ({ kind: "text", x, y, text: words, tone, size, align });
