import { CanvasTexture, SRGBColorSpace } from "three";
import type { MachineId, MissionState } from "../game/state";
import { type Fixes, machineBearings, trackFixes } from "../view/mapFixes";
import { MAP_SIZE, type MapTone, mapShapes, type MapView, type Shape } from "../view/mapShapes";
import { RELIEF_TILE, reliefTile } from "../view/mapRelief";
import { AMBER, GREEN, RED } from "./palette";
import type { Pose } from "./routes";
import { penOf } from "./screens";

const TONE_COLOURS: Readonly<Record<MapTone, string>> = {
  ink: GREEN,
  dim: "#44b86a",
  warning: AMBER,
  danger: RED,
  back: "#050807",
};

/** Gap between the strokes of a storm hatch, in pixels. */
const HATCH_GAP = 14;
const DASH = [6, 6];

export type MapPen = Pick<
  CanvasRenderingContext2D,
  | "fillStyle"
  | "strokeStyle"
  | "lineWidth"
  | "font"
  | "textAlign"
  | "textBaseline"
  | "fillRect"
  | "strokeRect"
  | "fillText"
  | "beginPath"
  | "moveTo"
  | "lineTo"
  | "arc"
  | "fill"
  | "stroke"
  | "setLineDash"
  | "save"
  | "restore"
  | "rect"
  | "clip"
  | "createImageData"
  | "putImageData"
>;

/** The pictures of the tiles of the relief, by scale, column and row, made once for every map TV. */
const RELIEFS = new Map<string, ImageData>();

type Painters = { readonly [K in Shape["kind"]]: (pen: MapPen, shape: Extract<Shape, { kind: K }>) => void };

const PAINTERS: Painters = {
  rect: (pen, { x, y, width, height, fill }) => {
    if (fill) {
      pen.fillRect(x, y, width, height);
    } else {
      pen.strokeRect(x, y, width, height);
    }
  },
  circle: (pen, { x, y, r, fill, dashed }) => {
    pen.setLineDash(dashed ? DASH : []);
    pen.beginPath();
    pen.arc(x, y, r, 0, 2 * Math.PI);
    if (fill) {
      pen.fill();
    } else {
      pen.stroke();
    }
    pen.setLineDash([]);
  },
  line: (pen, { points, width, dashed }) => {
    // Only a dashed line touches the dashes, and takes them off after itself.
    if (dashed) {
      pen.setLineDash(DASH);
    }
    pen.lineWidth = width;
    pen.beginPath();
    points.forEach(([x, y], index) => {
      if (index === 0) {
        pen.moveTo(x, y);
      } else {
        pen.lineTo(x, y);
      }
    });
    pen.stroke();
    pen.lineWidth = 2;
    if (dashed) {
      pen.setLineDash([]);
    }
  },
  text: (pen, { x, y, text, size, align }) => {
    pen.font = `bold ${size}px monospace`;
    pen.textAlign = align;
    pen.fillText(text, x, y);
  },
  relief: (pen, { scale, column, row, x, y, cropX, cropY, width, height }) => {
    const key = `${scale} ${column} ${row}`;
    let image = RELIEFS.get(key);
    if (!image) {
      image = pen.createImageData(RELIEF_TILE, RELIEF_TILE);
      image.data.set(reliefTile(scale, column, row));
      RELIEFS.set(key, image);
    }
    pen.putImageData(image, x, y, cropX, cropY, width, height);
  },
  clip: (pen, { x, y, width, height }) => {
    pen.save();
    pen.beginPath();
    pen.rect(x, y, width, height);
    pen.clip();
  },
  unclip: (pen) => {
    pen.restore();
  },
  hatch: (pen, { x, y, width, height }) => {
    pen.save();
    pen.beginPath();
    pen.rect(x, y, width, height);
    pen.clip();
    pen.lineWidth = 1;
    pen.beginPath();
    for (let start = 0; start < width + height; start += HATCH_GAP) {
      pen.moveTo(x + start, y);
      pen.lineTo(x + start - height, y + height);
    }
    pen.stroke();
    pen.restore();
  },
};

/** Paints the shapes of the map in order on a 2D pen. */
export function paintMap(pen: MapPen, shapes: readonly Shape[]): void {
  pen.textBaseline = "middle";
  pen.lineWidth = 2;
  for (const shape of shapes) {
    pen.fillStyle = TONE_COLOURS[shape.tone];
    pen.strokeStyle = TONE_COLOURS[shape.tone];
    (PAINTERS[shape.kind] as (pen: MapPen, shape: Shape) => void)(pen, shape);
  }
}

/** The map TV: where the machines are, as the camp last heard them. */
export interface MapMonitor {
  readonly texture: CanvasTexture;
  /** Takes the fixes of the frame and repaints the tube when the map differs from the one shown. */
  update(mission: MissionState, poseOf: (id: MachineId) => Pose, view?: MapView): void;
}

/** A map TV, dark until its first update. It keeps the last fixes of the machines itself. */
export function createMapMonitor(canvas: HTMLCanvasElement): MapMonitor {
  canvas.width = MAP_SIZE.width;
  canvas.height = MAP_SIZE.height;
  const pen = penOf(canvas) as unknown as MapPen;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  let fixes: Fixes | null = null;
  let shown = "";

  return {
    texture,
    update(mission, poseOf, view) {
      fixes = trackFixes(fixes, mission, machineBearings(mission, poseOf));
      const shapes = mapShapes(mission, fixes, view);
      const drawn = JSON.stringify(shapes);
      if (drawn === shown) {
        return;
      }
      shown = drawn;
      paintMap(pen, shapes);
      texture.needsUpdate = true;
    },
  };
}
