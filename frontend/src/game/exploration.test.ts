import { describe, expect, it } from "vitest";
import { cellsWithin, startExploration, TERRITORY_CELL, TERRITORY_CELLS } from "./exploration";
import { PLAY_AREA, ZONES } from "./zones";

describe("the grid of the territory", () => {
  it("covers the play area with cells of 25 m, row after row from the north-west", () => {
    expect(TERRITORY_CELL).toBe(25);
    expect(TERRITORY_CELLS).toHaveLength(256);
    expect(TERRITORY_CELLS[0]).toEqual({ x: PLAY_AREA.minX + 12.5, z: PLAY_AREA.minZ + 12.5 });
    expect(TERRITORY_CELLS[1]).toEqual({ x: PLAY_AREA.minX + 37.5, z: PLAY_AREA.minZ + 12.5 });
    expect(TERRITORY_CELLS.at(-1)).toEqual({ x: PLAY_AREA.maxX - 12.5, z: PLAY_AREA.maxZ - 12.5 });
  });

  it("finds the cells whose centre lies within a radius", () => {
    expect(cellsWithin(12.5, 12.5, 1)).toEqual([8 * 16 + 8]);
    expect(cellsWithin(0, 0, 18)).toHaveLength(4);
  });
});

describe("startExploration", () => {
  it("knows the camp and the zones of the raid, nothing else, and no site", () => {
    const start = startExploration();
    expect(start.found).toEqual([]);
    expect(start.hauled).toEqual([]);
    expect(start.expedition).toBeNull();
    for (const zone of [ZONES.camp, ZONES.dune7, ZONES.sampling]) {
      expect(start.explored).toEqual(expect.arrayContaining(cellsWithin(zone.x, zone.z, zone.radius)));
    }
    expect(start.explored).toEqual([...start.explored].sort((a, b) => a - b));
    expect(new Set(start.explored).size).toBe(start.explored.length);
    expect(start.explored.length / TERRITORY_CELLS.length).toBeLessThan(0.15);
  });
});
