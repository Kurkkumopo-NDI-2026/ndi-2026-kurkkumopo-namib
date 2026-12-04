import { describe, expect, it } from "vitest";
import {
  bedLevel,
  CANYON,
  canyonPlace,
  clearanceAt,
  CREVASSES,
  crackDepth,
  duneHeight,
  groundAt,
  heightAt,
  inCanyon,
  inCrevasseField,
  inSaltPan,
  MASSIF,
  massifHeight,
  onMassif,
  pathLength,
  placeOnPath,
  SALT_PAN,
  smoothstep,
} from "./relief";
import { PLAY_AREA, ZONES } from "./zones";

/** A point of the bed of the canyon, at a share of the way between two bends of its course. */
function onCourse(bend: number, share: number): [number, number] {
  const [from, to] = [CANYON.path[bend], CANYON.path[bend + 1]];
  return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
}

/** The point at some metres from a point of the course, square to the segment it lies on. */
function across(bend: number, share: number, metres: number): [number, number] {
  const [from, to] = [CANYON.path[bend], CANYON.path[bend + 1]];
  const length = Math.hypot(to[0] - from[0], to[1] - from[1]);
  const [x, z] = onCourse(bend, share);
  return [x - ((to[1] - from[1]) / length) * metres, z + ((to[0] - from[0]) / length) * metres];
}

describe("the geometry helpers", () => {
  it("measures a broken line and places a point against it", () => {
    const path = [
      [0, 0],
      [10, 0],
      [10, 10],
    ] as const;
    expect(pathLength(path)).toBe(20);
    expect(placeOnPath(path, 5, 3)).toEqual({ distance: 3, along: 5 });
    expect(placeOnPath(path, 12, 8)).toEqual({ distance: 2, along: 18 });
    expect(placeOnPath(path, -4, -3)).toEqual({ distance: 5, along: 0 });
  });

  it("eases from 0 to 1 between two edges", () => {
    expect(smoothstep(0, 10, -1)).toBe(0);
    expect(smoothstep(0, 10, 5)).toBe(0.5);
    expect(smoothstep(0, 10, 11)).toBe(1);
  });
});

describe("heightAt", () => {
  it("keeps the camp flat", () => {
    expect(heightAt(0, 0)).toBe(0);
    expect(heightAt(6.5, 2.5)).toBe(0);
    expect(heightAt(-9, 9)).toBe(0);
    expect(heightAt(19, 5)).toBe(0);
  });

  it("is the dune sea around the camp and the zones of the raid", () => {
    for (const zone of [ZONES.dune7, ZONES.sampling]) {
      expect(heightAt(zone.x, zone.z)).toBe(duneHeight(zone.x, zone.z));
    }
    expect(heightAt(60, 60)).toBeGreaterThan(2);
  });

  it("cuts a gorge 15 to 25 m deep in the rock shelf, with a flat bed falling to the mouth", () => {
    for (const bend of [0, 2, 3]) {
      const bed = heightAt(...onCourse(bend, 0.5));
      const rim = heightAt(...across(bend, 0.5, CANYON.rimHalf + 4));
      expect(rim - bed).toBeGreaterThan(15);
      expect(rim - bed).toBeLessThan(25);
      expect(Math.abs(heightAt(...across(bend, 0.5, CANYON.bedHalf - 2)) - bed)).toBeLessThan(0.5);
    }
    expect(bedLevel(0)).toBe(CANYON.bedSource);
    expect(bedLevel(pathLength(CANYON.path))).toBe(CANYON.bedMouth);
  });

  it("raises steep walls along the gorge, that open up at the mouth", () => {
    const wall = (bend: number): number =>
      (heightAt(...across(bend, 0.5, CANYON.rimHalf)) - heightAt(...across(bend, 0.5, CANYON.bedHalf))) /
      (CANYON.rimHalf - CANYON.bedHalf);
    expect(wall(3)).toBeGreaterThan(1.5);
    const mouth = heightAt(...across(7, 0.9, 20)) - heightAt(...onCourse(7, 0.9));
    expect(mouth / 20).toBeLessThan(0.6);
  });

  it("cracks the field of crevasses with narrow fissures several metres deep", () => {
    const [x, z] = [CREVASSES.x + CREVASSES.cracks[0][1][0], CREVASSES.z + CREVASSES.cracks[0][1][1]];
    expect(crackDepth(x, z)).toBe(CREVASSES.depth);
    expect(heightAt(x, z)).toBeLessThan(heightAt(x, z + 3) - 5);
    expect(crackDepth(x, z + CREVASSES.half)).toBe(0);
    expect(heightAt(CREVASSES.x, CREVASSES.z + CREVASSES.radius + CREVASSES.fade + 1)).toBe(
      duneHeight(CREVASSES.x, CREVASSES.z + CREVASSES.radius + CREVASSES.fade + 1),
    );
  });

  it("stands the massif out of the sand as the high point of the territory", () => {
    expect(heightAt(MASSIF.x, MASSIF.z)).toBe(MASSIF.top + 2);
    expect(massifHeight(MASSIF.plateau)).toBe(MASSIF.top);
    expect(massifHeight(MASSIF.cliff)).toBe(MASSIF.talus);
    expect(massifHeight(MASSIF.foot + 1)).toBe(0);
    let highest = 0;
    for (let x = PLAY_AREA.minX; x <= PLAY_AREA.maxX; x += 5) {
      for (let z = PLAY_AREA.minZ; z <= PLAY_AREA.maxZ; z += 5) {
        highest = Math.max(highest, heightAt(x, z));
      }
    }
    expect(highest).toBeLessThanOrEqual(heightAt(MASSIF.x, MASSIF.z));
    expect(highest).toBeGreaterThan(MASSIF.top);
  });

  it("lays the salt pan flat and low", () => {
    expect(heightAt(SALT_PAN.x - 35, SALT_PAN.z + 10)).toBe(SALT_PAN.level);
    expect(heightAt(SALT_PAN.x + 20, SALT_PAN.z + 30)).toBe(SALT_PAN.level);
  });

  it("is deterministic", () => {
    expect(heightAt(-27, 30)).toBe(heightAt(-27, 30));
  });
});

describe("groundAt", () => {
  it("names the ground of every feature", () => {
    expect(groundAt(3, 4)).toBe("camp");
    expect(groundAt(ZONES.dune7.x, ZONES.dune7.z)).toBe("dunes");
    expect(groundAt(MASSIF.x, MASSIF.z)).toBe("massif");
    expect(groundAt(...onCourse(3, 0.5))).toBe("canyonBed");
    expect(groundAt(...across(3, 0.5, CANYON.bedHalf + 3))).toBe("canyonWall");
    expect(groundAt(...across(3, 0.5, CANYON.rimHalf + 5))).toBe("rock");
    expect(groundAt(CREVASSES.x, CREVASSES.z)).toBe("crevasses");
    expect(groundAt(SALT_PAN.x + 30, SALT_PAN.z + 10)).toBe("salt");
  });

  it("has no wall where the canyon opens up at its mouth", () => {
    expect(groundAt(...across(7, 0.8, CANYON.bedHalf + 3))).not.toBe("canyonWall");
  });

  it("answers the predicates of each feature", () => {
    expect(inCanyon(...across(2, 0.5, CANYON.rimHalf - 1))).toBe(true);
    expect(inCanyon(...across(2, 0.5, CANYON.rimHalf + 1))).toBe(false);
    expect(inCrevasseField(CREVASSES.x + CREVASSES.radius - 1, CREVASSES.z)).toBe(true);
    expect(inCrevasseField(CREVASSES.x + CREVASSES.radius + 1, CREVASSES.z)).toBe(false);
    expect(onMassif(MASSIF.x, MASSIF.z)).toBe(true);
    expect(onMassif(MASSIF.x + MASSIF.foot * 1.3, MASSIF.z)).toBe(false);
    expect(inSaltPan(SALT_PAN.x, SALT_PAN.z + SALT_PAN.rz - 1)).toBe(true);
    expect(inSaltPan(SALT_PAN.x, SALT_PAN.z + SALT_PAN.rz + 1)).toBe(false);
    expect(canyonPlace(...onCourse(0, 0)).along).toBe(0);
    expect(canyonPlace(150, 150).distance).toBe(Infinity);
  });
});

describe("clearanceAt", () => {
  it("is the highest ground around a place, the place itself on flat sand", () => {
    expect(clearanceAt(0, 0, 5)).toBe(0);
    const bed = onCourse(3, 0.5);
    expect(clearanceAt(...bed, 4)).toBeCloseTo(heightAt(...bed), 0);
    expect(clearanceAt(...bed, CANYON.rimHalf + 4)).toBeGreaterThan(heightAt(...bed) + 15);
  });
});
