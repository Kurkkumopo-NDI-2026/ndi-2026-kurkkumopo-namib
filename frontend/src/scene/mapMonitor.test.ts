import { describe, expect, it } from "vitest";
import { type MachineId, startMission } from "../game/state";
import type { Shape } from "../view/mapShapes";
import { createMapMonitor, type MapPen, paintMap } from "./mapMonitor";
import { GREEN, RED } from "./palette";
import type { Pose } from "./routes";

/** A pen that writes down every call and every style it was given. */
function fakePen(): { pen: MapPen; calls: string[] } {
  const calls: string[] = [];
  const log =
    (name: string) =>
    (...args: unknown[]): void => {
      calls.push(`${name} ${args.join(",")}`);
    };
  const styles: Record<string, unknown> = {};
  const image = (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) });
  const pen = new Proxy(styles, {
    get: (_, name: string) => (name === "createImageData" ? image : log(name)),
    set: (_, name: string, value: unknown) => {
      calls.push(`${name}=${String(value)}`);
      return true;
    },
  }) as unknown as MapPen;
  return { pen, calls };
}

describe("paintMap", () => {
  it("fills or outlines rectangles in the tone of each shape", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [
      { kind: "rect", x: 1, y: 2, width: 3, height: 4, tone: "ink", fill: true },
      { kind: "rect", x: 5, y: 6, width: 7, height: 8, tone: "danger", fill: false },
    ]);
    expect(calls).toEqual([
      "textBaseline=middle",
      "lineWidth=2",
      `fillStyle=${GREEN}`,
      `strokeStyle=${GREEN}`,
      "fillRect 1,2,3,4",
      `fillStyle=${RED}`,
      `strokeStyle=${RED}`,
      "strokeRect 5,6,7,8",
    ]);
  });

  it("draws circles whole, dashed or not", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [
      { kind: "circle", x: 10, y: 20, r: 5, tone: "dim", fill: true, dashed: false },
      { kind: "circle", x: 10, y: 20, r: 5, tone: "dim", fill: false, dashed: true },
    ]);
    expect(calls).toContain(`arc 10,20,5,0,${2 * Math.PI}`);
    expect(calls).toContain("fill ");
    expect(calls).toContain("setLineDash 6,6");
    expect(calls).toContain("stroke ");
  });

  it("draws a line through its points, then gives the pen back its width", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [
      {
        kind: "line",
        points: [
          [0, 0],
          [4, 5],
          [6, 7],
        ],
        tone: "warning",
        width: 1,
      },
    ]);
    expect(calls.slice(4)).toEqual(["lineWidth=1", "beginPath ", "moveTo 0,0", "lineTo 4,5", "lineTo 6,7", "stroke ", "lineWidth=2"]);
  });

  it("dashes a planned way, and takes the dashes off after it", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [{ kind: "line", points: [[0, 0], [4, 5]], tone: "warning", width: 2, dashed: true }]);
    expect(calls.slice(4, 5)).toEqual(["setLineDash 6,6"]);
    expect(calls.at(-1)).toBe("setLineDash ");
  });

  it("lays a tile of the relief as a picture, made once, cropped to what shows of it", () => {
    const { pen, calls } = fakePen();
    const relief: Shape = { kind: "relief", scale: "camp", column: -1, row: 0, x: -20, y: 52, cropX: 36, cropY: 0, width: 28, height: 64, tone: "back" };
    paintMap(pen, [relief, relief]);
    expect(calls.filter((call) => call.startsWith("putImageData"))).toHaveLength(2);
    expect(calls.filter((call) => call.startsWith("putImageData") && call.endsWith(",-20,52,36,0,28,64"))).toHaveLength(2);
  });

  it("draws the shapes between a clip and an unclip inside its rectangle only", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [
      { kind: "clip", x: 16, y: 52, width: 540, height: 448, tone: "back" },
      { kind: "unclip", tone: "back" },
    ]);
    expect(calls.filter((call) => !call.includes("="))).toEqual(["save ", "beginPath ", "rect 16,52,540,448", "clip ", "restore "]);
  });

  it("writes text in a bold monospace of its size, aligned as asked", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [{ kind: "text", x: 3, y: 4, text: "D1", tone: "back", size: 14, align: "right" }]);
    expect(calls.slice(4)).toEqual(["font=bold 14px monospace", "textAlign=right", "fillText D1,3,4"]);
  });

  it("hatches inside its rectangle only", () => {
    const { pen, calls } = fakePen();
    paintMap(pen, [{ kind: "hatch", x: 10, y: 20, width: 28, height: 14, tone: "warning" }]);
    expect(calls.slice(4)).toEqual([
      "save ",
      "beginPath ",
      "rect 10,20,28,14",
      "clip ",
      "lineWidth=1",
      "beginPath ",
      "moveTo 10,20",
      "lineTo -4,34",
      "moveTo 24,20",
      "lineTo 10,34",
      "moveTo 38,20",
      "lineTo 24,34",
      "stroke ",
      "restore ",
    ]);
  });
});

describe("createMapMonitor", () => {
  const docked = (id: MachineId): Pose => ({ x: id.length, y: 0, z: 0, heading: 0 });

  function setup() {
    const { pen, calls } = fakePen();
    const canvas = { width: 0, height: 0, getContext: () => pen } as unknown as HTMLCanvasElement;
    return { canvas, calls, monitor: createMapMonitor(canvas) };
  }

  it("draws on a 4:3 canvas, dark until the first update", () => {
    const { canvas, calls, monitor } = setup();
    expect([canvas.width, canvas.height]).toEqual([800, 600]);
    expect(monitor.texture.image).toBe(canvas);
    expect(calls).toEqual([]);
  });

  it("paints the map, and again only when it changes", () => {
    const { calls, monitor } = setup();
    const version = monitor.texture.version;
    const mission = startMission(4);
    monitor.update(mission, docked);
    expect(calls).toContain("fillText CARTE DU RAID,16,20");
    expect(monitor.texture.version).toBe(version + 1);
    const painted = calls.length;
    monitor.update(mission, docked);
    expect(calls).toHaveLength(painted);
    monitor.update(mission, (id) => ({ ...docked(id), x: 30 }));
    expect(calls.length).toBeGreaterThan(painted);
    expect(monitor.texture.version).toBe(version + 2);
  });
});
