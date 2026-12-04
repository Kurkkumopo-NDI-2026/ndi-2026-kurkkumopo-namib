import { PlaneGeometry } from "three";
import { describe, expect, it } from "vitest";
import { ZONES } from "../game/zones";
import { groundAt } from "../game/relief";
import { buildRidges, groundTint, ridgeHeight, sandTint, strewn, sunkIn, tintTerrain } from "./scenery";
import { heightAt } from "./terrain";

describe("sandTint", () => {
  it("bleaches the crests and reddens the hollows", () => {
    const crest = sandTint(14, 1);
    const hollow = sandTint(-2, 1);
    expect(crest).toEqual([1, 0.97, 0.9]);
    expect(hollow).toEqual([0.74, 0.6, 0.5]);
    expect(sandTint(40, 1)).toEqual(crest);
    expect(sandTint(-9, 1)).toEqual(hollow);
  });

  it("darkens a face turned away from the sky, never to black", () => {
    expect(sandTint(14, 0)[0]).toBeCloseTo(0.72);
    expect(sandTint(14, -1)[0]).toBeCloseTo(0.72);
    expect(sandTint(14, 0.5)[0]).toBeCloseTo(0.86);
  });
});

describe("groundTint", () => {
  it("tints the dunes and the camp as sand, the other grounds in their own colour, with the same lee", () => {
    expect(groundTint("dunes", 14, 1)).toEqual(sandTint(14, 1));
    expect(groundTint("camp", 3, 0.5)).toEqual(sandTint(3, 0.5));
    const salt = groundTint("salt", -4, 1);
    expect(salt[2]).toBeGreaterThan(1);
    const rock = groundTint("massif", 40, 1);
    expect(Math.max(...rock)).toBeLessThan(0.6);
    expect(groundTint("massif", 40, 0)[0]).toBeCloseTo(rock[0] * 0.72);
  });
});

describe("tintTerrain", () => {
  it("gives every corner the tint of its height and slope", () => {
    const geometry = new PlaneGeometry(2, 2, 1, 1);
    geometry.rotateX(-Math.PI / 2);
    geometry.getAttribute("position").setY(0, 14);
    tintTerrain(geometry);
    const colour = geometry.getAttribute("color");
    expect(colour.count).toBe(4);
    expect(colour.getX(0)).toBeCloseTo(1);
    expect(colour.getZ(1)).toBeCloseTo(sandTint(0, 1)[2]);
  });
});

describe("strewn", () => {
  const placements = strewn();

  it("strews the same rocks and dead trees every time, beyond the camp", () => {
    expect(strewn()).toEqual(placements);
    expect(placements.length).toBeGreaterThan(50);
    expect(new Set(placements.map(({ model }) => model))).toEqual(new Set(["rock-a", "rock-b", "rock-c", "dead-acacia"]));
    for (const { x, z, scale } of placements) {
      expect(Math.hypot(x, z)).toBeGreaterThan(30);
      expect(Math.hypot(x, z)).toBeLessThan(292);
      expect(["canyonBed", "canyonWall", "massif", "salt"]).not.toContain(groundAt(x, z));
      expect(scale).toBeGreaterThanOrEqual(0.7);
      expect(scale).toBeLessThan(2.6);
    }
  });

  it("keeps the zones where the machines work clear", () => {
    for (const { x, z } of placements) {
      for (const zone of Object.values(ZONES)) {
        expect(Math.hypot(x - zone.x, z - zone.z)).toBeGreaterThanOrEqual(zone.radius + 8);
      }
    }
  });

  it("sinks each thing a little in the sand, more when it is big", () => {
    expect(sunkIn({ model: "rock-a", x: 60, z: 40, turn: 0 })).toBeCloseTo(heightAt(60, 40) - 0.15);
    expect(sunkIn({ model: "rock-a", x: 60, z: 40, turn: 0, scale: 2 })).toBeCloseTo(heightAt(60, 40) - 0.3);
  });
});

describe("the ridges", () => {
  it("rise in a few massifs with a jagged line, never lower than a dune", () => {
    const heights = Array.from({ length: 360 }, (_, degree) => ridgeHeight((degree * Math.PI) / 180));
    expect(Math.min(...heights)).toBeGreaterThanOrEqual(16);
    expect(Math.max(...heights)).toBeGreaterThan(35);
    expect(Math.max(...heights)).toBeLessThan(60);
  });

  it("close the horizon all around the sand, from below the ground to their crest", () => {
    const ridges = buildRidges();
    const position = ridges.geometry.getAttribute("position");
    expect(ridges.name).toBe("Ridges");
    expect(position.count).toBe(96 * 6);
    expect(Math.hypot(position.getX(1), position.getZ(1))).toBeCloseTo(300);
    expect(position.getY(0)).toBe(-6);
    expect(position.getY(1)).toBeCloseTo(ridgeHeight(0));
    expect(position.getX(position.count - 1)).toBeCloseTo(position.getX(0));
    expect(ridges.geometry.getAttribute("normal").count).toBe(position.count);
  });
});
