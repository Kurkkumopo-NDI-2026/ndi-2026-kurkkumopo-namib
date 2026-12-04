import { CanvasTexture, Mesh, MeshBasicMaterial, type PerspectiveCamera, PlaneGeometry, SRGBColorSpace } from "three";
import { AMBER } from "./palette";
import { penOf } from "./screens";

const WIDTH = 768;
const HEIGHT = 576;
const BAND = 40;
/** Dark backing of the texts, so that they read over any picture. */
const BACKING = "#050807";
/** The lines stay inside the corners of the targeting frame, clear of the edges of the tube. */
const INSET = 44;
const MARGIN = 60;
/** The telemetry block sits on the right, under the top line, one reading per line, always as many. */
const BLOCK_WIDTH = 210;
const BLOCK_LINE = 26;
const BLOCK_PAD = 10;
/** Distance of the overlay in front of the camera, past its near plane. */
const DEPTH = 2;

/** Text over the drone feed: the camera and what it shows at the top, its telemetry on the right, the keys at the bottom. */
export interface FeedOverlay {
  readonly plane: Mesh;
  /** Repaints the texts when they differ from the ones shown. */
  show(top: string, bottom: string, readings: readonly string[]): void;
}

/** An overlay set in front of the camera, which must be in the scene it films. Clear until its first lines. */
export function createFeedOverlay(camera: PerspectiveCamera, canvas: HTMLCanvasElement): FeedOverlay {
  canvas.width = WIDTH;
  canvas.height = HEIGHT;
  const pen = penOf(canvas);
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
    show(top, bottom, readings) {
      const texts = [top, bottom, ...readings].join("\n");
      if (texts === shown) {
        return;
      }
      shown = texts;
      pen.textBaseline = "middle";
      for (const [line, y, size] of [
        [top, INSET, 22],
        [bottom, HEIGHT - INSET - BAND, 18],
      ] as const) {
        pen.fillStyle = BACKING;
        pen.fillRect(0, y, WIDTH, BAND);
        pen.font = `bold ${size}px monospace`;
        pen.fillStyle = AMBER;
        pen.fillText(line, MARGIN, y + BAND / 2);
      }
      const left = WIDTH - MARGIN - BLOCK_WIDTH;
      const blockTop = INSET + BAND + BLOCK_PAD;
      pen.fillStyle = BACKING;
      pen.fillRect(left, blockTop, BLOCK_WIDTH, BLOCK_LINE * readings.length + 2 * BLOCK_PAD);
      pen.font = "bold 18px monospace";
      pen.fillStyle = AMBER;
      readings.forEach((reading, rank) => {
        pen.fillText(reading, left + BLOCK_PAD, blockTop + BLOCK_PAD + BLOCK_LINE * (rank + 0.5));
      });
      texture.needsUpdate = true;
    },
  };
}
