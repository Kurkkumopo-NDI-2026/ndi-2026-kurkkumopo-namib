import type { Mesh } from "three";
import { describe, expect, it } from "vitest";
import { groundAt } from "../game/relief";
import { SITES } from "../game/sites";
import { buildLandmarks, LANDMARKS } from "./landmarks";
import { heightAt } from "./terrain";

describe("LANDMARKS", () => {
  it("stands each landmark at its site, the seep and the acacia in the bed of the canyon", () => {
    expect(LANDMARKS.filter(({ kind }) => kind === "cairn")).toHaveLength(3);
    for (const { kind, x, z } of LANDMARKS) {
      const near = Object.values(SITES).some((site) => Math.hypot(site.x - x, site.z - z) <= site.radius);
      expect(near, kind).toBe(true);
    }
    for (const kind of ["seep", "tree"]) {
      const landmark = LANDMARKS.find((candidate) => candidate.kind === kind)!;
      expect(groundAt(landmark.x, landmark.z)).toBe("canyonBed");
    }
  });
});

describe("buildLandmarks", () => {
  it("builds every landmark of simple shapes, named after its kind, on the ground", () => {
    const group = buildLandmarks();
    expect(group.name).toBe("Landmarks");
    expect(group.children).toHaveLength(LANDMARKS.length);
    group.children.forEach((landmark, rank) => {
      const { kind, x, z, turn } = LANDMARKS[rank];
      expect(landmark.name).toBe(`landmark-${kind}`);
      expect(landmark.position.toArray()).toEqual([x, heightAt(x, z), z]);
      expect(landmark.rotation.y).toBe(turn);
      expect(landmark.children.length).toBeGreaterThanOrEqual(2);
      expect((landmark.children[0] as Mesh).castShadow).toBe(true);
    });
  });
});
