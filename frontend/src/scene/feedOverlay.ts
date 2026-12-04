import { CanvasTexture, Mesh, MeshBasicMaterial, type PerspectiveCamera, PlaneGeometry, SRGBColorSpace } from "three";
import { AMBER } from "./palette";
import { penOf } from "./screens";

const WIDTH = 768;
const HEIGHT = 576;
const BAND = 40;
/** The lines stay inside the corners of the targeting frame, clear of the edges of the tube. */
const INSET = 44;
const MARGIN = 60;
/** Distance of the overlay in front of the camera, past its near plane. */
const DEPTH = 2;

/** Two lines of text over the drone feed: what is followed at the top, the keys at the bottom. */
export interface FeedOverlay {
  readonly plane: Mesh;
  /** Repaints the lines when they differ from the ones shown. */
  show(top: string, bottom: string): void;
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
    show(top, bottom) {
      if (`${top}\n${bottom}` === shown) {
        return;
      }
      shown = `${top}\n${bottom}`;
      pen.font = "bold 22px monospace";
      pen.textBaseline = "middle";
      for (const [line, y] of [
        [top, INSET],
        [bottom, HEIGHT - INSET - BAND],
      ] as const) {
        pen.fillStyle = "#050807";
        pen.fillRect(0, y, WIDTH, BAND);
        pen.fillStyle = AMBER;
        pen.fillText(line, MARGIN, y + BAND / 2);
      }
      texture.needsUpdate = true;
    },
  };
}
