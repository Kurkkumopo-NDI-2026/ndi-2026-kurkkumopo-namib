import { describe, expect, it } from "vitest";
import { PLAY_AREA } from "../game/zones";
import { FRAME, groundOf, toMapAt, WINDOWS } from "./mapDraw";

describe("the scales of the map", () => {
  it("holds the whole territory in the frame, centred", () => {
    const [left, top] = toMapAt("territory", PLAY_AREA.minX, PLAY_AREA.minZ);
    const [right, bottom] = toMapAt("territory", PLAY_AREA.maxX, PLAY_AREA.maxZ);
    expect(left - FRAME.left).toBeCloseTo(FRAME.left + FRAME.width - right, -1);
    expect(top).toBeGreaterThanOrEqual(FRAME.top);
    expect(bottom).toBeLessThanOrEqual(FRAME.top + FRAME.height);
    expect(WINDOWS.territory.scale).toBeLessThan(WINDOWS.camp.scale);
  });

  it("finds the ground under a pixel, the inverse of where a point falls", () => {
    const [x, z] = groundOf("camp", ...toMapAt("camp", 12, -20));
    expect(x).toBeCloseTo(12, 0);
    expect(z).toBeCloseTo(-20, 0);
  });
});
