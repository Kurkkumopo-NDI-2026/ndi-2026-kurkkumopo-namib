import { describe, expect, it } from "vitest";
import {
  costAt,
  GRID_STEP,
  groundsAlong,
  itineraryTo,
  MULE_GATE,
  nearestNode,
  nodePoint,
  searchNodes,
  straighten,
} from "./itinerary";
import { groundAt, MASSIF, pathLength } from "./relief";
import { SITE_IDS, SITES } from "./sites";
import { PLAY_AREA } from "./zones";

describe("the grid of the itineraries", () => {
  it("puts a node every few metres over the territory, and finds the nearest one", () => {
    expect(nodePoint(0)).toEqual([PLAY_AREA.minX, PLAY_AREA.minZ]);
    expect(nodePoint(nearestNode(3, -5))).toEqual([0, -8]);
    expect(nodePoint(nearestNode(9999, -9999))).toEqual([PLAY_AREA.maxX, PLAY_AREA.minZ]);
    expect(GRID_STEP).toBe(8);
  });

  it("weighs the grounds for the mule, the walls and the cliffs out of reach", () => {
    expect(costAt(0, 0)).toBe(1);
    expect(costAt(MASSIF.x, MASSIF.z)).toBe(Infinity);
    expect(costAt(SITES.crevasses.x, SITES.crevasses.z)).toBeGreaterThan(costAt(SITES.arch.x, SITES.arch.z));
    expect(costAt(SITES.saltPan.x, SITES.saltPan.z)).toBeLessThan(1);
  });
});

describe("searchNodes", () => {
  it("finds the chain of nodes to a neighbour, or none into the massif", () => {
    const start = nearestNode(0, 0);
    expect(searchNodes(start, start + 1)).toEqual([start, start + 1]);
    expect(searchNodes(start, nearestNode(MASSIF.x, MASSIF.z))).toBeNull();
  });
});

describe("straighten", () => {
  it("goes straight over open ground, and keeps the bends a wall asks for", () => {
    const open = [
      [0, 30],
      [10, 34],
      [20, 30],
    ] as const;
    expect(straighten(open)).toEqual([
      [0, 30],
      [20, 30],
    ]);
    const around = [
      [MASSIF.x - 60, MASSIF.z],
      [MASSIF.x, MASSIF.z + 70],
      [MASSIF.x + 60, MASSIF.z],
    ] as const;
    expect(straighten(around)).toHaveLength(3);
  });
});

describe("itineraryTo", () => {
  it("leads the mule from the camp to each site it can reach, never over a wall or a cliff", () => {
    for (const site of SITE_IDS.filter((id) => id !== "summit")) {
      const itinerary = itineraryTo(site);
      expect(itinerary, site).not.toBeNull();
      const { path, length } = itinerary!;
      expect(path[0]).toEqual(MULE_GATE);
      const [x, z] = path.at(-1)!;
      expect(Math.hypot(x - SITES[site].x, z - SITES[site].z)).toBeLessThanOrEqual(SITES[site].radius);
      expect(length).toBeCloseTo(pathLength(path));
      expect(groundsAlong(path)).not.toContain("canyonWall");
      expect(groundsAlong(path)).not.toContain("massif");
    }
  });

  it("enters the canyon by its mouth and follows its bed up to the seep", () => {
    const { path } = itineraryTo("seep")!;
    expect(groundsAlong(path)).toContain("canyonBed");
    expect(path.some(([x, z]) => Math.hypot(x - SITES.mouth.x, z - SITES.mouth.z) < 30)).toBe(true);
    expect(groundAt(...path.at(-1)!)).toBe("canyonBed");
  });

  it("finds no way up the cliffs of the summit, and searches each site once", () => {
    expect(itineraryTo("summit")).toBeNull();
    expect(itineraryTo("summit")).toBeNull();
    expect(itineraryTo("arch")).toBe(itineraryTo("arch"));
  });
});
