import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { GREEN } from "../scene/palette";
import type { ScreenName } from "../scene/screens";
import { Canvas } from "./canvas";
import { trackFixes } from "../view/mapFixes";
import { mapShapes } from "../view/mapShapes";
import { circle, rect, text } from "../view/mapDraw";
import { drawWall, drawWallMap, livePages, WALL } from "./wall";

const mission = startMission(1);
const boxes = Object.entries(WALL);

function wall(pages = livePages(mission), labels = {}) {
  const canvas = new Canvas(80, 22);
  drawWall(canvas, pages, labels);
  return canvas.plain();
}

describe("WALL", () => {
  it("keeps every screen inside 80 columns, under the visor", () => {
    for (const [, box] of boxes) {
      expect(box.x + box.width).toBeLessThanOrEqual(80);
      expect(box.y).toBeGreaterThanOrEqual(2);
    }
  });

  it("never lays one screen over another", () => {
    const covered = new Set<string>();
    for (const [, box] of boxes) {
      for (let x = box.x; x < box.x + box.width; x += 1) {
        for (let y = box.y; y < box.y + box.height; y += 1) {
          expect(covered.has(`${x},${y}`)).toBe(false);
          covered.add(`${x},${y}`);
        }
      }
    }
  });
});

describe("livePages", () => {
  it("gives the page of each live screen of the mission", () => {
    const pages = livePages(mission);
    expect(Object.keys(pages).sort()).toEqual(
      ["Screen_Alerts", "Screen_Aux_1", "Screen_Aux_2", "Screen_Checklist", "Screen_Metrics"].sort(),
    );
    expect(pages.Screen_Checklist?.title.length).toBeGreaterThan(0);
  });
});

describe("drawWall", () => {
  it("draws each screen it has a page for, in its place", () => {
    const lines = wall();
    expect(lines[2].startsWith("┏")).toBe(true);
    expect(lines[12].startsWith("┏")).toBe(true);
    expect([...lines[2]].slice(53).join("")).toMatch(/^┏━+┓$/);
  });

  it("leaves the place of a screen without a page empty", () => {
    expect(wall().every((line) => [...line].slice(27, 53).join("").trim() === "")).toBe(true);
  });

  it("writes the label of each screen on its bottom edge", () => {
    const labels: Partial<Record<ScreenName, string>> = { Screen_Checklist: "/checklist" };
    expect(wall(livePages(mission), labels)[11]).toContain(" /checklist ");
  });

  it("draws a screen given a page of its own", () => {
    const minitel = { title: "3615 MIRAGE", ink: GREEN, lines: ["MIRA> BONJOUR"], keys: "" };
    expect(wall({ Screen_Minitel: minitel })[11]).toContain("3615 MIRAGE");
  });

  it("closes the wide gaps of a page so its values show in a small screen", () => {
    const metrics = {
      title: "COCKPIT",
      ink: GREEN,
      lines: ["HYDRATATION        100 %", { text: "TEMP.         39 C", tone: "danger" as const }],
      keys: "",
    };
    const lines = wall({ Screen_Metrics: metrics });
    expect(lines[4]).toContain("HYDRATATION  100 %");
    expect(lines[5]).toContain("TEMP.  39 C");
  });

  it("stays within 80 columns", () => {
    expect(wall().every((line) => [...line].length <= 80)).toBe(true);
  });
});

describe("drawWallMap", () => {
  const box = WALL.Screen_Map;

  function wallMap(shapes: Parameters<typeof drawWallMap>[1], label = "") {
    const canvas = new Canvas(80, 22);
    drawWallMap(canvas, shapes, label);
    return canvas.plain().slice(box.y, box.y + box.height).map((line) => [...line].slice(box.x).join(""));
  }

  it("frames the map under the name of its screen, with its label", () => {
    const shown = wallMap([], "/carte");
    expect(shown[1]).toContain("CARTE");
    expect(shown[5]).toContain(" /carte ");
  });

  it("keeps the ground of the map and leaves out its names and frame", () => {
    const shapes = [rect(16, 52, 540, 448, "ink", false), text(300, 250, "CAMP", "ink", 12), circle(286, 276, 2, "ink", true)];
    const ground = wallMap(shapes).slice(2, 5).join("");
    expect(ground).toContain("●");
    expect(ground).not.toContain("CAMP");
    expect(ground).not.toContain("─");
  });

  it("draws the map of a real mission inside its screen", () => {
    const mission = startMission(1);
    const bearing = { x: 0, z: 0, heading: 0 };
    const fixes = trackFixes(null, mission, { mule: bearing, scout: bearing, drone1: bearing, drone2: bearing });
    const shown = wallMap(mapShapes(mission, fixes));
    expect(shown.every((line) => [...line].length <= box.width)).toBe(true);
    expect(shown.slice(2, 5).join("").trim()).not.toBe("");
  });
});
