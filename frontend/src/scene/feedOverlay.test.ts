import { type MeshBasicMaterial, PerspectiveCamera, type PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import type { Shape } from "../view/mapShapes";
import { createFeedOverlay, type FeedText } from "./feedOverlay";

function setup() {
  const texts: string[] = [];
  const calls: string[] = [];
  const pen = new Proxy(
    {},
    {
      get: (_, name) => (...args: unknown[]) => {
        calls.push(String(name));
        if (name === "fillText") {
          texts.push(String(args[0]));
        }
      },
    },
  );
  const canvas = { getContext: () => pen } as unknown as HTMLCanvasElement;
  const camera = new PerspectiveCamera(50, 4 / 3, 1, 400);
  return { overlay: createFeedOverlay(camera, canvas), camera, texts, calls };
}

const mast: FeedText = {
  title: "CAMERA DU MAT · CAMP",
  status: "VUE FIXE",
  notes: [],
  keys: ["[1 MAT]"],
  readings: ["ALIM CAMP", "CAP 180 S"],
  menu: [],
};

const dot: Shape = { kind: "circle", x: 100, y: 400, r: 3, tone: "ink", fill: true, dashed: false };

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
    overlay.show(mast, [], null);
    expect(texts).toEqual(["CAMERA DU MAT · CAMP", "VUE FIXE", "[1 MAT]", "ALIM CAMP", "CAP 180 S"]);
    expect(texture.version).toBe(version + 1);
    overlay.show(mast, [], null);
    expect(texts).toHaveLength(5);
    overlay.show({ ...mast, readings: ["ALIM CAMP", "CAP 181 S"] }, [], null);
    expect(texts).toHaveLength(10);
  });

  it("writes the warnings, the list of the autopilot, every key line, and clears what it drew before", () => {
    const { overlay, texts, calls } = setup();
    overlay.show({ ...mast, notes: ["BATTERIE 30 %"], keys: ["A", "B"], menu: ["ALLER A :", "1 DUNE 7"] }, [], null);
    expect(texts).toEqual(expect.arrayContaining(["BATTERIE 30 %", "A", "B", "ALLER A :", "1 DUNE 7"]));
    expect(calls[0]).toBe("clearRect");
  });

  it("paints the radar clipped to its square", () => {
    const { overlay, calls } = setup();
    overlay.show(mast, [dot], null);
    expect(calls.slice(calls.indexOf("clip") - 3, calls.indexOf("clip") + 1)).toEqual(["save", "beginPath", "rect", "clip"]);
    expect(calls).toContain("arc");
  });

  it("points at the target with a diamond in sight or an arrow at the edge, and names it", () => {
    const { overlay, texts, calls } = setup();
    overlay.show(mast, [], { x: 300, y: 200, angle: 0, inside: true, label: "DUNE 7 · 84 M" });
    expect(texts.at(-1)).toBe("DUNE 7 · 84 M");
    expect(calls).not.toContain("closePath");
    overlay.show(mast, [], { x: 700, y: 200, angle: 0.3, inside: false, label: "CAMP · 20 M" });
    expect(texts.at(-1)).toBe("CAMP · 20 M");
    expect(calls).toContain("closePath");
  });
});
