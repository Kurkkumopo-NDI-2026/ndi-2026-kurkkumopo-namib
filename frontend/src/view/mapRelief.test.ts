import { describe, expect, it } from "vitest";
import { MASSIF, SALT_PAN } from "../game/relief";
import { FRAME, toMapAt } from "./mapDraw";
import { crosses, hillshade, RELIEF_TILE, reliefShapes, reliefTile } from "./mapRelief";

/** The colour of the pixel of the relief of the territory where a point of the ground falls. */
function pixelAt(x: number, z: number): number[] {
  const [px, py] = toMapAt("territory", x, z).map((pixel, axis) => pixel - [FRAME.left, FRAME.top][axis]);
  const tile = reliefTile("territory", Math.floor(px / RELIEF_TILE), Math.floor(py / RELIEF_TILE));
  const index = ((py % RELIEF_TILE) * RELIEF_TILE + (px % RELIEF_TILE)) * 4;
  return [...tile.slice(index, index + 4)];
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

describe("reliefTile", () => {
  it("draws each tile once per scale, opaque", () => {
    const pixels = reliefTile("territory", 0, 0);
    expect(pixels).toHaveLength(RELIEF_TILE * RELIEF_TILE * 4);
    expect(reliefTile("territory", 0, 0)).toBe(pixels);
    expect(pixels[3]).toBe(255);
    expect(reliefTile("camp", 0, 0)).not.toBe(pixels);
    expect(reliefTile("camp", -1, 0)).not.toEqual(reliefTile("camp", 0, 0));
  });

  it("paints the salt pale and the massif amber", () => {
    const salt = pixelAt(SALT_PAN.x - 30, SALT_PAN.z + 10);
    expect(salt[2]).toBeGreaterThan(120);
    const massif = pixelAt(MASSIF.x + 5, MASSIF.z + 5);
    expect(massif[0]).toBeGreaterThan(massif[2]);
  });
});

describe("reliefShapes", () => {
  /** The pixels of the frame the tiles cover, which must be all of them, once. */
  function covered(shapes: ReturnType<typeof reliefShapes>): number {
    return shapes.reduce((sum, shape) => sum + (shape.kind === "relief" ? shape.width * shape.height : 0), 0);
  }

  it("covers the frame with the tiles of the scale as it first shows", () => {
    const tiles = reliefShapes("territory");
    expect(covered(tiles)).toBe(FRAME.width * FRAME.height);
    expect(tiles[0]).toEqual({
      kind: "relief",
      scale: "territory",
      column: 0,
      row: 0,
      x: FRAME.left,
      y: FRAME.top,
      cropX: 0,
      cropY: 0,
      width: RELIEF_TILE,
      height: RELIEF_TILE,
      tone: "back",
    });
  });

  it("shifts the tiles against a move of the window, cropping those cut by the edge of the frame", () => {
    const tiles = reliefShapes("camp", [-100, 30]);
    expect(covered(tiles)).toBe(FRAME.width * FRAME.height);
    expect(tiles[0]).toMatchObject({ column: -2, row: 0, x: FRAME.left - 28, y: FRAME.top - 30, cropX: 28, cropY: 30, width: 36, height: 34 });
    for (const tile of tiles) {
      if (tile.kind === "relief") {
        expect(tile.x + tile.cropX).toBeGreaterThanOrEqual(FRAME.left);
        expect(tile.x + tile.cropX + tile.width).toBeLessThanOrEqual(FRAME.left + FRAME.width);
      }
    }
  });
});
