import { describe, expect, it } from "vitest";
import { PLAY_AREA } from "../game/zones";
import { clampPan, FRAME, groundOf, inFrame, projectAt, toMapAt, WINDOWS, windowOf } from "./mapDraw";

describe("the scales of the map", () => {
  it("holds the whole territory in the frame, centred", () => {
    const [left, top] = toMapAt("territory", PLAY_AREA.minX, PLAY_AREA.minZ);
    const [right, bottom] = toMapAt("territory", PLAY_AREA.maxX, PLAY_AREA.maxZ);
    expect(left - FRAME.left).toBeCloseTo(FRAME.left + FRAME.width - right, -1);
    expect(top).toBeGreaterThanOrEqual(FRAME.top);
    expect(bottom).toBeLessThanOrEqual(FRAME.top + FRAME.height);
    expect(WINDOWS.territory.scale).toBeLessThan(WINDOWS.camp.scale);
  });

  it("tells the points the frame holds from those held at its edge", () => {
    expect(inFrame("camp", 0, 0)).toBe(true);
    expect(inFrame("camp", 120, 0)).toBe(false);
    expect(inFrame("camp", 0, -90)).toBe(false);
    expect(inFrame("territory", 120, 0)).toBe(true);
  });

  it("finds the ground under a pixel, the inverse of where a point falls", () => {
    const [x, z] = groundOf("camp", ...toMapAt("camp", 12, -20));
    expect(x).toBeCloseTo(12, 0);
    expect(z).toBeCloseTo(-20, 0);
  });
});

describe("a window moved over the territory", () => {
  it("moves the ground under the frame by the pixels of the move", () => {
    const moved = windowOf("camp", [40, -8]);
    expect(moved).toEqual({ minX: WINDOWS.camp.minX + 10, minZ: WINDOWS.camp.minZ - 2, scale: WINDOWS.camp.scale });
    expect(toMapAt(moved, 10, 0)).toEqual(toMapAt("camp", 0, 2));
    expect(windowOf("territory")).toEqual(WINDOWS.territory);
  });

  it("projects a point out of the frame where it truly falls, where the map holds it at the edge", () => {
    expect(projectAt("camp", 500, 0)[0]).toBeGreaterThan(FRAME.left + FRAME.width);
    expect(toMapAt("camp", 500, 0)[0]).toBe(FRAME.left + FRAME.width);
  });

  it("keeps the frame of the camp on the territory, in whole pixels, and the territory still", () => {
    const [east, south] = clampPan("camp", [1e6, 1e6]);
    const corner = windowOf("camp", [east, south]);
    expect(corner.minX + FRAME.width / corner.scale).toBeLessThanOrEqual(PLAY_AREA.maxX);
    expect(corner.minZ + FRAME.height / corner.scale).toBeLessThanOrEqual(PLAY_AREA.maxZ);
    const [west, north] = clampPan("camp", [-1e6, -1e6]);
    expect(windowOf("camp", [west, north]).minX).toBeGreaterThanOrEqual(PLAY_AREA.minX);
    expect(windowOf("camp", [west, north]).minZ).toBeGreaterThanOrEqual(PLAY_AREA.minZ);
    expect(clampPan("camp", [10.4, -3.6])).toEqual([10, -4]);
    expect(clampPan("territory", [50, -50])).toEqual([0, 0]);
  });
});
