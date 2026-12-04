import { describe, expect, it } from "vitest";
import { MASSIF, SALT_PAN } from "../game/relief";
import { FRAME, toMapAt } from "./mapDraw";
import { crosses, hillshade, reliefPixels } from "./mapRelief";

/** The colour of the pixel of the relief of the territory where a point of the ground falls. */
function pixelAt(x: number, z: number): number[] {
  const [px, py] = toMapAt("territory", x, z);
  const index = ((py - FRAME.top) * FRAME.width + (px - FRAME.left)) * 4;
  return [...reliefPixels("territory").slice(index, index + 4)];
}

describe("hillshade", () => {
  it("lights the slopes that face the north-west, and shades the others", () => {
    const flat = hillshade(0, 0);
    expect(hillshade(-1, -1)).toBeGreaterThan(flat);
    expect(hillshade(2, 2)).toBe(0.6);
    expect(hillshade(-0.7, -0.7)).toBeLessThanOrEqual(1.4);
  });
});

describe("crosses", () => {
  it("tells when a contour line lies between two heights", () => {
    expect(crosses(4, 6, 5)).toBe(true);
    expect(crosses(6, 9, 5)).toBe(false);
  });
});

describe("reliefPixels", () => {
  it("draws the frame once per scale, opaque", () => {
    const pixels = reliefPixels("territory");
    expect(pixels).toHaveLength(FRAME.width * FRAME.height * 4);
    expect(reliefPixels("territory")).toBe(pixels);
    expect(pixels[3]).toBe(255);
    expect(reliefPixels("camp")).not.toBe(pixels);
  });

  it("paints the salt pale and the massif amber", () => {
    const salt = pixelAt(SALT_PAN.x - 30, SALT_PAN.z + 10);
    expect(salt[2]).toBeGreaterThan(120);
    const massif = pixelAt(MASSIF.x + 5, MASSIF.z + 5);
    expect(massif[0]).toBeGreaterThan(massif[2]);
  });
});
