import { LinearMipmapLinearFilter, RepeatWrapping } from "three";
import { describe, expect, it } from "vitest";
import { SAND_TILE, sandShade, sandTexture } from "./sand";

describe("sandShade", () => {
  it("stays bright, so the sand keeps its colour", () => {
    for (let y = 0; y < SAND_TILE; y += 9) {
      for (let x = 0; x < SAND_TILE; x += 7) {
        expect(sandShade(x, y)).toBeGreaterThan(0.8);
        expect(sandShade(x, y)).toBeLessThan(1);
      }
    }
  });

  it("is the same for the same pixel", () => {
    expect(sandShade(31, 77)).toBe(sandShade(31, 77));
  });

  it("varies from grain to grain", () => {
    expect(sandShade(10, 10)).not.toBeCloseTo(sandShade(11, 10), 3);
  });
});

describe("sandTexture", () => {
  it("is a square grey tile that repeats on both axes", () => {
    const texture = sandTexture();
    const { width, height } = texture.image;
    const data = texture.image.data as Uint8Array;
    expect([width, height]).toEqual([SAND_TILE, SAND_TILE]);
    expect(texture.wrapS).toBe(RepeatWrapping);
    expect(texture.wrapT).toBe(RepeatWrapping);
    expect(texture.minFilter).toBe(LinearMipmapLinearFilter);
    expect([data[0], data[3]]).toEqual([Math.round(sandShade(0, 0) * 255), 255]);
    expect(data[1]).toBe(data[0]);
    expect(data[2]).toBe(data[0]);
  });
});
