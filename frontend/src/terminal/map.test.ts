import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { circle, line, rect, text } from "../view/mapDraw";
import { trackFixes } from "../view/mapFixes";
import { mapShapes, type Shape } from "../view/mapShapes";
import { Canvas } from "./canvas";
import { drawMap } from "./map";

const BOX = { x: 0, y: 0, width: 80, height: 30 };

function drawn(shapes: readonly Shape[], box = BOX) {
  const canvas = new Canvas(box.x + box.width, box.y + box.height);
  drawMap(canvas, box, shapes);
  return canvas;
}

function plain(shapes: readonly Shape[]) {
  return drawn(shapes).plain().filter((row) => row !== "");
}

describe("drawMap", () => {
  it("outlines an empty rectangle", () => {
    expect(plain([rect(0, 0, 50, 60, "ink", false)])).toEqual(["┌───┐", "│   │", "└───┘"]);
  });

  it("draws a rectangle one row high as a cell of the dune, full when mapped", () => {
    expect(plain([rect(0, 0, 30, 20, "ink", true)])).toEqual(["▓▓"]);
    expect(plain([rect(0, 0, 30, 20, "ink", false)])).toEqual(["░░"]);
  });

  it("keeps a rectangle lower than a row on the row of its middle", () => {
    expect(drawn([rect(0, 10, 30, 20, "ink", false)]).plain().slice(0, 2)).toEqual(["", "░░"]);
  });

  it("paints a wide filled rectangle as a block of colour", () => {
    expect(drawn([rect(0, 0, 60, 40, "warning", true)]).colored()[1]).toContain("48;5;215m      ");
  });

  it("marks a small filled rectangle by its centre", () => {
    expect(plain([rect(0, 0, 20, 40, "ink", true)])).toEqual([" ■"]);
  });

  it("clears what lies under a filled rectangle of the tube's dark", () => {
    expect(plain([line([[0, 10], [90, 10]], "ink", 1), rect(0, 0, 50, 20, "back", true)])).toEqual(["     ·····"]);
  });

  it("marks a small circle as a dot, full or hollow", () => {
    expect(plain([circle(15, 25, 5, "ink", true)])).toEqual([" ●"]);
    expect(plain([circle(15, 25, 5, "ink", false)])).toEqual([" ○"]);
  });

  it("traces a large circle, dotted when dashed", () => {
    expect(plain([circle(400, 300, 100, "ink", false)]).join("")).toContain("∙");
    expect(plain([circle(400, 300, 100, "ink", false, true)]).join("")).toContain("·");
  });

  it("traces a line, heavy when it is thick", () => {
    expect(plain([line([[0, 10], [90, 10]], "ink", 1)])).toEqual(["··········"]);
    expect(plain([line([[0, 10], [90, 10]], "danger", 3)])).toEqual(["━━━━━━━━━━"]);
  });

  it("hatches an area every other cell", () => {
    expect(plain([{ kind: "hatch", x: 0, y: 0, width: 40, height: 40, tone: "warning" }])).toEqual(["╱ ╱", " ╱ ╱"]);
  });

  it("leaves out the relief, which is a picture", () => {
    const relief: Shape = { kind: "relief", scale: "camp", column: 0, row: 0, x: 0, y: 0, cropX: 0, cropY: 0, width: 64, height: 64, tone: "back" };
    const clip: Shape = { kind: "clip", x: 0, y: 0, width: 800, height: 600, tone: "back" };
    expect(plain([relief, clip, { kind: "unclip", tone: "back" }])).toEqual([]);
  });

  it("writes names over the drawing, by their alignment", () => {
    const names = [text(0, 0, "NORD", "ink", 12), text(100, 20, "DUNE", "ink", 12, "center"), text(100, 40, "CAMP", "ink", 12, "right")];
    expect(plain([line([[0, 10], [90, 10]], "ink", 1), ...names])).toEqual(["NORD······", "        DUNE", "      CAMP"]);
  });

  it("skips a name that would run into another", () => {
    const names = [text(0, 0, "CAMP", "ink", 12), text(40, 0, "DUNE", "ink", 12), text(50, 0, "PUITS", "ink", 12)];
    expect(plain(names)).toEqual(["CAMP PUITS"]);
  });

  it("shows only the area it is given, scaled to the box", () => {
    const zoomed = new Canvas(8, 3);
    const area = { left: 100, top: 100, width: 80, height: 60 };
    drawMap(zoomed, { x: 0, y: 0, width: 8, height: 3 }, [rect(100, 100, 50, 60, "ink", false)], area);
    expect(zoomed.plain()).toEqual(["┌───┐", "│   │", "└───┘"]);
  });

  it("stays inside its box", () => {
    const box = { x: 2, y: 1, width: 8, height: 3 };
    const lines = drawn([rect(0, 0, 800, 600, "ink", false), text(780, 300, "LOIN", "ink", 12)], box).plain();
    expect(lines).toEqual(["", "  ┌──────┐", "  │      L", "  └──────┘"]);
  });

  it("draws the map of a real mission in 80 columns", () => {
    const mission = startMission(1);
    const bearing = { x: 0, z: 0, heading: 0 };
    const fixes = trackFixes(null, mission, { mule: bearing, scout: bearing, drone1: bearing, drone2: bearing });
    const lines = drawn(mapShapes(mission, fixes)).plain();
    expect(lines.join("\n")).toContain("CARTE");
    expect(lines.every((row) => [...row].length <= 80)).toBe(true);
  });
});
