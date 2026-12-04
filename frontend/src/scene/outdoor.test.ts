import { type Mesh, type MeshStandardMaterial } from "three";
import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { CAMP_LAYOUT } from "./assets";
import { buildOutdoor, pickModel } from "./outdoor";
import { DOCKS } from "./routes";
import { heightAt } from "./terrain";
import { fakeModels } from "./testModels";

describe("buildOutdoor", () => {
  it("places every model of the layout, plus the four machines at their docks", () => {
    const { scene, machines } = buildOutdoor(fakeModels());
    const placed = scene.children.filter((child) => child.type === "Group");
    expect(placed).toHaveLength(CAMP_LAYOUT.length + 4);
    expect(machines.drone2.position.toArray()).toEqual([0, 0, 0]);
    expect(machines.mule.name).toBe("mule");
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
    const { scene, machines } = buildOutdoor(fakeModels());
    const sun = scene.children.find((child) => child.type === "DirectionalLight");
    expect(sun?.castShadow).toBe(true);
    expect(scene.getObjectByName("Terrain")?.receiveShadow).toBe(true);
    expect(scene.getObjectByName("tent-lab_Body")?.castShadow).toBe(true);
    expect(machines.scout.children[0].castShadow).toBe(true);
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

const mission = startMission(1);
const launched = { ...mission, machines: { ...mission.machines, mule: { ...mission.machines.mule, deployed: true } } };

describe("animate", () => {
  it("spins the turbine rotor around its shaft", () => {
    const outdoor = buildOutdoor(fakeModels());
    outdoor.animate(2, mission);
    const rotor = outdoor.spinners.find((spinner) => spinner.part.name === "Rotor");
    expect(rotor?.part.rotation.z).toBeCloseTo(4.8);
  });

  it("stands the docked machines at their docks", () => {
    const outdoor = buildOutdoor(fakeModels());
    outdoor.animate(0, mission);
    const { x, y, z } = DOCKS.mule;
    expect(outdoor.machines.mule.position.toArray()).toEqual([x, y, z]);
    expect(outdoor.machines.mule.rotation.y).toBe(DOCKS.mule.heading);
    expect(outdoor.poseOf("mule")).toMatchObject({ x, y, z });
  });

  it("drives a launched machine out, turning its wheels only while it moves", () => {
    const outdoor = buildOutdoor(fakeModels());
    const wheel = outdoor.machines.mule.getObjectByName("Wheel_1")!;
    outdoor.animate(0, launched);
    expect(wheel.rotation.x).toBe(0);
    outdoor.animate(0.2, launched);
    outdoor.animate(0.4, launched);
    expect(wheel.rotation.x).toBeGreaterThan(0);
    const { x, z } = outdoor.machines.mule.position;
    expect(Math.hypot(x - DOCKS.mule.x, z - DOCKS.mule.z)).toBeCloseTo(1.2);
    expect(outdoor.machines.mule.position.y).toBe(heightAt(x, z));
  });

  it("moves at most a quarter of a second at once, after a pause of the page", () => {
    const outdoor = buildOutdoor(fakeModels());
    outdoor.animate(10, launched);
    const { x, z } = outdoor.machines.mule.position;
    expect(Math.hypot(x - DOCKS.mule.x, z - DOCKS.mule.z)).toBeCloseTo(0.75);
  });

  it("spins the propellers of a drone in flight only", () => {
    const outdoor = buildOutdoor(fakeModels());
    const flying = outdoor.machines.drone1.getObjectByName("Prop_1")!;
    const resting = outdoor.machines.drone2.getObjectByName("Prop_1")!;
    for (const seconds of [0.25, 0.5, 0.75]) {
      outdoor.animate(seconds, mission);
    }
    expect(flying.rotation.y).toBeGreaterThan(0);
    expect(resting.rotation.y).toBe(0);
  });

  it("leaves a machine broken down out there askew", () => {
    const outdoor = buildOutdoor(fakeModels());
    const down = { ...launched, machines: { ...launched.machines, mule: { ...launched.machines.mule, status: "down" as const } } };
    outdoor.animate(0.1, down);
    expect(outdoor.machines.mule.rotation.z).toBeCloseTo(0.3);
    expect(outdoor.machines.scout.rotation.z).toBe(0);
  });
});
