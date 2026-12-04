import { type MeshBasicMaterial, PerspectiveCamera, type PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { createFeedOverlay } from "./feedOverlay";

function setup() {
  const texts: string[] = [];
  const pen = { fillRect: () => undefined, fillText: (text: string) => texts.push(text) };
  const canvas = { getContext: () => pen } as unknown as HTMLCanvasElement;
  const camera = new PerspectiveCamera(50, 4 / 3, 1, 400);
  return { overlay: createFeedOverlay(camera, canvas), camera, texts };
}

describe("createFeedOverlay", () => {
  it("fills the view of the camera, in front of its near plane, over everything", () => {
    const { overlay, camera } = setup();
    expect(overlay.plane.parent).toBe(camera);
    expect(overlay.plane.position.z).toBe(-2);
    const { width, height } = (overlay.plane.geometry as PlaneGeometry).parameters;
    expect(height).toBeCloseTo(4 * Math.tan((25 * Math.PI) / 180));
    expect(width / height).toBeCloseTo(4 / 3);
    expect(overlay.plane.material).toMatchObject({ transparent: true, depthTest: false, fog: false });
  });

  it("writes its lines and its telemetry, and only repaints when they change", () => {
    const { overlay, texts } = setup();
    const texture = (overlay.plane.material as MeshBasicMaterial).map!;
    const version = texture.version;
    overlay.show("CAMERA DU MAT · CAMP", "[1 MAT]", ["ALIM CAMP", "CAP 180 S"]);
    expect(texts).toEqual(["CAMERA DU MAT · CAMP", "[1 MAT]", "ALIM CAMP", "CAP 180 S"]);
    expect(texture.version).toBe(version + 1);
    overlay.show("CAMERA DU MAT · CAMP", "[1 MAT]", ["ALIM CAMP", "CAP 180 S"]);
    expect(texts).toHaveLength(4);
    overlay.show("CAMERA DU MAT · CAMP", "[1 MAT]", ["ALIM CAMP", "CAP 181 S"]);
    expect(texts).toHaveLength(8);
  });
});
