import { CanvasTexture, Mesh, MeshBasicMaterial, type PerspectiveCamera, PlaneGeometry, SRGBColorSpace } from "three";
import type { Shape } from "../view/mapShapes";
import type { Pointer } from "../view/pointer";
import { RADAR } from "../view/radar";
import { type MapPen, paintMap } from "./mapMonitor";
import { AMBER } from "./palette";
import { penOf } from "./screens";

export const FEED_SIZE = { width: 768, height: 576 } as const;
const { width: WIDTH, height: HEIGHT } = FEED_SIZE;
const BAND = 40;
const STATUS_BAND = 30;
/** Dark backing of the texts, so that they read over any picture. */
const BACKING = "#050807";
/** The lines stay inside the corners of the targeting frame, clear of the edges of the tube. */
const INSET = 44;
const MARGIN = 60;
/** The telemetry block sits on the right, under the status line, one reading per line, always as many. */
const BLOCK_WIDTH = 210;
const BLOCK_LINE = 26;
const BLOCK_PAD = 10;
const BLOCK_TOP = INSET + BAND + STATUS_BAND + BLOCK_PAD;
/** The warnings sit on the left, under the status line; the key lines at the bottom. */
const NOTE_WIDTH = 430;
const KEY_LINE = 24;
/** The list of the autopilot sits in the middle of the picture. */
const MENU = { left: 250, top: 190, width: 268, line: 28 } as const;
/** Size of the arrow or of the diamond of the pointer, in pixels. */
const MARK = 14;
/** Distance of the overlay in front of the camera, past its near plane. */
const DEPTH = 2;

/** The texts over the drone feed. */
export interface FeedText {
  /** The camera and what it shows, at the top. */
  readonly title: string;
  /** Who flies and what for, under the title. */
  readonly status: string;
  /** Warnings, on the left under the status. */
  readonly notes: readonly string[];
  /** The keys that work, at the bottom. */
  readonly keys: readonly string[];
  /** The telemetry, on the right. */
  readonly readings: readonly string[];
  /** The list of the autopilot while one is open, in the middle. */
  readonly menu: readonly string[];
}

/** A pointer at the target of the drone, with its name and distance. */
export interface Marker extends Pointer {
  readonly label: string;
}

/** The texts, the radar inset and the pointer over the drone feed. */
export interface FeedOverlay {
  readonly plane: Mesh;
  /** Repaints the overlay when anything differs from what it shows. Without a radar, no inset is drawn. */
  show(text: FeedText, radar: readonly Shape[], marker: Marker | null): void;
}

type OverlayPen = MapPen & Pick<CanvasRenderingContext2D, "clearRect" | "closePath" | "translate" | "rotate">;

/** A line of text on a dark band, full width. */
function band(pen: OverlayPen, line: string, top: number, height: number, size: number): void {
  pen.fillStyle = BACKING;
  pen.fillRect(0, top, WIDTH, height);
  pen.font = `bold ${size}px monospace`;
  pen.fillStyle = AMBER;
  pen.fillText(line, MARGIN, top + height / 2);
}

/** Lines of text on a dark block, from its top left corner. */
function block(pen: OverlayPen, lines: readonly string[], left: number, top: number, width: number, line = BLOCK_LINE): void {
  if (lines.length === 0) {
    return;
  }
  pen.fillStyle = BACKING;
  pen.fillRect(left, top, width, line * lines.length + 2 * BLOCK_PAD);
  pen.fillStyle = AMBER;
  lines.forEach((text, rank) => {
    pen.fillText(text, left + BLOCK_PAD, top + BLOCK_PAD + line * (rank + 0.5));
  });
}

function paintTexts(pen: OverlayPen, { title, status, notes, keys, readings, menu }: FeedText): void {
  band(pen, title, INSET, BAND, 22);
  band(pen, status, INSET + BAND, STATUS_BAND, 18);
  const keysTop = HEIGHT - INSET - KEY_LINE * keys.length - BLOCK_PAD;
  pen.fillStyle = BACKING;
  pen.fillRect(0, keysTop, WIDTH, KEY_LINE * keys.length + BLOCK_PAD);
  pen.font = "bold 16px monospace";
  pen.fillStyle = AMBER;
  keys.forEach((line, rank) => pen.fillText(line, MARGIN, keysTop + BLOCK_PAD / 2 + KEY_LINE * (rank + 0.5)));
  pen.font = "bold 18px monospace";
  block(pen, readings, WIDTH - MARGIN - BLOCK_WIDTH, BLOCK_TOP, BLOCK_WIDTH);
  pen.font = "bold 15px monospace";
  block(pen, notes, MARGIN, BLOCK_TOP, NOTE_WIDTH);
  pen.font = "bold 20px monospace";
  block(pen, menu, MENU.left, MENU.top, MENU.width, MENU.line);
}

/** The radar inset, clipped to its square. */
function paintRadar(pen: OverlayPen, radar: readonly Shape[]): void {
  pen.save();
  pen.beginPath();
  pen.rect(RADAR.left, RADAR.top, RADAR.size, RADAR.size);
  pen.clip();
  paintMap(pen, radar);
  pen.restore();
}

/** A diamond on a target in sight, or an arrow at the edge towards one out of sight, with its name and distance. */
function paintMarker(pen: OverlayPen, { x, y, angle, inside, label }: Marker): void {
  pen.save();
  pen.translate(x, y);
  pen.rotate(inside ? Math.PI / 4 : angle);
  pen.fillStyle = AMBER;
  pen.beginPath();
  if (inside) {
    pen.rect(-MARK / 2, -MARK / 2, MARK, MARK);
  } else {
    pen.moveTo(MARK, 0);
    pen.lineTo(-MARK / 2, -MARK / 2);
    pen.lineTo(-MARK / 2, MARK / 2);
    pen.closePath();
  }
  pen.fill();
  pen.restore();
  pen.font = "bold 15px monospace";
  pen.textAlign = "center";
  pen.fillStyle = BACKING;
  pen.fillRect(x - label.length * 4.6 - 4, y + MARK + 2, label.length * 9.2 + 8, 20);
  pen.fillStyle = AMBER;
  pen.fillText(label, x, y + MARK + 12);
  pen.textAlign = "left";
}

/** An overlay set in front of the camera, which must be in the scene it films. Clear until its first lines. */
export function createFeedOverlay(camera: PerspectiveCamera, canvas: HTMLCanvasElement): FeedOverlay {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = penOf(canvas) as unknown as OverlayPen;
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  const height = 2 * DEPTH * Math.tan((camera.fov * Math.PI) / 360);
  const plane = new Mesh(
    new PlaneGeometry(height * camera.aspect, height),
    new MeshBasicMaterial({ map: texture, transparent: true, depthTest: false, depthWrite: false, fog: false }),
  );
  plane.position.z = -DEPTH;
  plane.renderOrder = 1;
  camera.add(plane);
  let shown = "";

  return {
    plane,
    show(text, radar, marker) {
      const drawn = JSON.stringify([text, radar, marker]);
      if (drawn === shown) {
        return;
      }
      shown = drawn;
      pen.clearRect(0, 0, WIDTH, HEIGHT);
      pen.textBaseline = "middle";
      pen.textAlign = "left";
      paintTexts(pen, text);
      if (radar.length > 0) {
        paintRadar(pen, radar);
      }
      if (marker) {
        paintMarker(pen, marker);
      }
      texture.needsUpdate = true;
    },
  };
}
