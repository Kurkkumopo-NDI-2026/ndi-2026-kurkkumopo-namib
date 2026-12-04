import { type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { CAMP_LAYOUT } from "./assets";
import { animateOutdoor, buildOutdoor, pickModel } from "./outdoor";
import { heightAt } from "./terrain";
import { fakeModels } from "./testModels";

describe("buildOutdoor", () => {
  it("places every model of the layout, plus the scout", () => {
    const { scene } = buildOutdoor(fakeModels());
    const placed = scene.children.filter((child) => child.type === "Group");
    expect(placed).toHaveLength(CAMP_LAYOUT.length + 1);
  });

  it("applies position, turn and scale", () => {
    const { scene } = buildOutdoor(fakeModels());
    const rocks = scene.children.filter((child) => child.name === "rock-a");
    const big = rocks[1];
    expect(big.position.toArray()).toEqual([-27, heightAt(-27, 24), 24]);
    expect(big.rotation.y).toBe(2.8);
    expect(big.scale.x).toBe(1.6);
    expect(rocks[0].scale.x).toBe(1);
  });

  it("shapes the terrain with the dune height field", () => {
    const { scene } = buildOutdoor(fakeModels());
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    const position = terrain.geometry.getAttribute("position");
    for (const i of [0, 500, 4000, position.count - 1]) {
      expect(position.getY(i)).toBeCloseTo(heightAt(position.getX(i), position.getZ(i)), 4);
    }
  });

  it("finds the moving parts of both turbines, the antenna, the mast and the scout", () => {
    const { spinners } = buildOutdoor(fakeModels());
    expect(spinners.map((spinner) => spinner.part.name).sort()).toEqual([
      "Anemometer",
      "Dish",
      "Rotor",
      "Rotor",
      "Sensor",
    ]);
  });

  it("covers the terrain with a sand texture repeated every few metres", () => {
    const { scene } = buildOutdoor(fakeModels());
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    const map = (terrain.material as MeshStandardMaterial).map;
    expect(map?.repeat.x).toBe(42);
    expect(map?.repeat.y).toBe(42);
  });

  it("lets the sun cast the shadow of everything that stands on the sand", () => {
    const { scene, scout } = buildOutdoor(fakeModels());
    const sun = scene.children.find((child) => child.type === "DirectionalLight");
    expect(sun?.castShadow).toBe(true);
    expect(scene.getObjectByName("Terrain")?.receiveShadow).toBe(true);
    expect(scene.getObjectByName("tent-lab_Body")?.castShadow).toBe(true);
    expect(scout.children[0].castShadow).toBe(true);
  });

  it("fails clearly when a model is missing", () => {
    const models = fakeModels();
    models.delete("helipad");
    expect(() => buildOutdoor(models)).toThrow("Model not loaded: helipad");
  });
});

describe("pickModel", () => {
  it("returns a copy so the same model can be placed twice", () => {
    const models = fakeModels();
    expect(pickModel(models, "rock-a")).not.toBe(models.get("rock-a"));
  });
});

describe("animateOutdoor", () => {
  it("spins the turbine rotor around its shaft", () => {
    const outdoor = buildOutdoor(fakeModels());
    animateOutdoor(outdoor, 2);
    const rotor = outdoor.spinners.find((spinner) => spinner.part.name === "Rotor");
    expect(rotor?.part.rotation.z).toBeCloseTo(4.8);
  });

  it("makes the scout patrol around the camp, on the sand", () => {
    const outdoor = buildOutdoor(fakeModels());
    animateOutdoor(outdoor, 0);
    const start = outdoor.scout.position.clone();
    animateOutdoor(outdoor, 10);
    const { x, y, z } = outdoor.scout.position;
    expect(start.distanceTo(outdoor.scout.position)).toBeGreaterThan(5);
    expect(Math.hypot(x, z)).toBeCloseTo(27);
    expect(y).toBe(heightAt(x, z));
  });
});
