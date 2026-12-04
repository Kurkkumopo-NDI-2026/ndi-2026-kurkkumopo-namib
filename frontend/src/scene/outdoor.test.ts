import {
  type Color,
  type DirectionalLight,
  type Fog,
  Group,
  type Mesh,
  type MeshStandardMaterial,
  type Object3D,
} from "three";
import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { CAMP_LAYOUT } from "./assets";
import { buildOutdoor, pickModel } from "./outdoor";
import { ALTITUDE } from "../game/survey";
import { DOCKS } from "./routes";
import { strewn, sunkIn } from "./scenery";
import { heightAt } from "./terrain";
import { fakeModels } from "./testModels";

describe("buildOutdoor", () => {
  it("places every model of the layout, what is strewn over the dunes, the four machines at their docks and the viper", () => {
    const { scene, machines } = buildOutdoor(fakeModels());
    const placed = scene.children.filter((child) => child.type === "Group");
    expect(placed).toHaveLength(CAMP_LAYOUT.length + strewn().length + 7);
    expect(scene.getObjectByName("Landmarks")).toBeDefined();
    expect(scene.getObjectByName("PhotoMarks")).toBeDefined();
    expect(machines.drone2.position.toArray()).toEqual([0, 0, 0]);
    expect(machines.mule.name).toBe("mule");
  });

  it("names everything it places after its model, as the loaded scenes of the models are not", () => {
    const models = fakeModels();
    for (const model of models.values()) {
      model.name = "Scene";
    }
    const { scene } = buildOutdoor(models);
    expect(scene.getObjectByName("tent-lab")).toBeDefined();
    expect(scene.getObjectByName("viper")).toBeDefined();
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

  it("shapes the terrain with the relief of the territory, in shared corners", () => {
    const { scene } = buildOutdoor(fakeModels());
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    const position = terrain.geometry.getAttribute("position");
    expect(position.count).toBe(401 * 401);
    expect(terrain.geometry.index).not.toBeNull();
    for (const i of [0, 500, 4000, position.count - 1]) {
      expect(position.getY(i)).toBeCloseTo(heightAt(position.getX(i), position.getZ(i)), 4);
    }
  });

  it("tints the sand by height and slope, and closes the horizon with ridges", () => {
    const { scene } = buildOutdoor(fakeModels());
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    expect((terrain.material as MeshStandardMaterial).vertexColors).toBe(true);
    expect(terrain.geometry.getAttribute("color").count).toBe(terrain.geometry.getAttribute("position").count);
    expect(scene.getObjectByName("Ridges")).toBeDefined();
  });

  it("sinks what is strewn over the dunes a little in the sand", () => {
    const { scene } = buildOutdoor(fakeModels());
    const [first] = strewn();
    const far = scene.children.find((child) => child.position.x === first.x && child.position.z === first.z);
    expect(far?.name).toBe(first.model);
    expect(far?.position.y).toBeCloseTo(sunkIn(first));
    expect(far?.scale.x).toBeCloseTo(first.scale as number);
  });

  it("finds the parts that spin on their own: the antenna, the mast and the scout", () => {
    const { spinners } = buildOutdoor(fakeModels());
    expect(spinners.map((spinner) => spinner.part.name).sort()).toEqual(["Anemometer", "Dish", "Sensor"]);
  });

  it("covers the terrain with a sand texture repeated every few metres", () => {
    const { scene } = buildOutdoor(fakeModels());
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    const map = (terrain.material as MeshStandardMaterial).map;
    expect(map?.repeat.x).toBe(64);
    expect(map?.repeat.y).toBe(64);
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
  it("spins the antenna dish with time", () => {
    const outdoor = buildOutdoor(fakeModels());
    outdoor.animate(2, mission);
    const dish = outdoor.spinners.find((spinner) => spinner.part.name === "Dish");
    expect(dish?.part.rotation.y).toBeCloseTo(0.5);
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
    expect(Math.hypot(x - DOCKS.mule.x, z - DOCKS.mule.z)).toBeCloseTo(1.5);
    expect(outdoor.machines.mule.position.y).toBe(heightAt(x, z));
  });

  it("moves at most a quarter of a second at once, after a pause of the page", () => {
    const outdoor = buildOutdoor(fakeModels());
    outdoor.animate(10, launched);
    const { x, z } = outdoor.machines.mule.position;
    expect(Math.hypot(x - DOCKS.mule.x, z - DOCKS.mule.z)).toBeCloseTo(0.9375);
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

  it("flies the survey drone where the game says it is, at the survey height, while drone 2 keeps its route", () => {
    const both = { ...mission, machines: { ...mission.machines, drone2: { ...mission.machines.drone2, deployed: true } } };
    const there = { ...both, survey: { ...both.survey, drone: "drone1" as const, x: 20, z: 0, heading: 0, altitude: ALTITUDE.cruise } };
    const outdoor = runCamp(there, 12);
    const pose = outdoor.poseOf("drone1");
    expect(pose.x).toBeCloseTo(20, 1);
    expect(pose.z).toBeCloseTo(0, 1);
    expect(pose.y).toBeGreaterThan(heightAt(20, 0) + ALTITUDE.cruise - 0.25);
    expect(pose.y).toBeLessThan(heightAt(20, 0) + ALTITUDE.cruise + 0.25);
    expect(pose.heading).toBeCloseTo(Math.PI / 2);
    expect(outdoor.machines.drone1.rotation.order).toBe("YXZ");
    expect(outdoor.poseOf("drone2").y).toBeGreaterThan(19);
  });

  it("banks the survey drone into its turns, rigidly with its model", () => {
    const outdoor = buildOutdoor(fakeModels());
    const flown = (heading: number) => ({ ...mission, survey: { ...mission.survey, drone: "drone1" as const, x: 14, z: 5, heading, altitude: ALTITUDE.cruise } });
    runCamp(flown(0), 6, outdoor);
    for (let frame = 1; frame <= 8; frame += 1) {
      outdoor.animate(6 + frame / 10, flown(frame * 0.15));
    }
    const pose = outdoor.poseOf("drone1");
    expect(pose.roll).toBeGreaterThan(0.1);
    expect(outdoor.machines.drone1.rotation.z).toBe(pose.roll);
    expect(outdoor.machines.drone1.position.y).toBe(pose.y);
  });

  it("leaves a machine broken down out there askew", () => {
    const outdoor = buildOutdoor(fakeModels());
    const down = { ...launched, machines: { ...launched.machines, mule: { ...launched.machines.mule, status: "down" as const } } };
    outdoor.animate(0.1, down);
    expect(outdoor.machines.mule.rotation.z).toBeCloseTo(0.3);
    expect(outdoor.machines.scout.rotation.z).toBe(0);
  });
});

/** Runs the camp for some seconds, by quarters of a second. */
function runCamp(state: typeof mission, seconds: number, outdoor = buildOutdoor(fakeModels())) {
  for (let quarter = 1; quarter <= seconds * 4; quarter += 1) {
    outdoor.animate(quarter / 4, state);
  }
  return outdoor;
}

function part(outdoor: ReturnType<typeof buildOutdoor>, name: string): Object3D {
  return outdoor.scene.getObjectByName(name)!;
}

describe("the camp", () => {
  const camp = (change: Partial<typeof mission.camp>) => ({ ...mission, camp: { ...mission.camp, ...change } });

  it("turns the turbines with the wind, and slows them down to a stop once braked", () => {
    const outdoor = runCamp(mission, 3);
    const rotor = part(outdoor, "Rotor");
    expect(rotor.rotation.z).toBeGreaterThan(1);
    runCamp(camp({ turbinesBraked: true }), 3, outdoor);
    const stopped = rotor.rotation.z;
    outdoor.animate(4, camp({ turbinesBraked: true }));
    expect(rotor.rotation.z).toBe(stopped);
    expect(rotor.rotation.x).toBe(0);
  });

  it("leaves broken turbines still and askew", () => {
    const outdoor = runCamp(camp({ turbinesBroken: true }), 1);
    expect(part(outdoor, "Rotor").rotation.toArray().slice(0, 3)).toEqual([0.35, 0, 0]);
  });

  it("folds the panels on their hinge in a short movement", () => {
    const outdoor = buildOutdoor(fakeModels());
    const folded = camp({ panelsFolded: true });
    outdoor.animate(0.25, folded);
    expect(part(outdoor, "Panels").rotation.x).toBeCloseTo(-1 / 6);
    runCamp(folded, 2, outdoor);
    expect(part(outdoor, "Panels").rotation.x).toBe(-1);
  });

  it("covers the panels with sand after a storm, on a material of their own", () => {
    const models = fakeModels();
    models.get("solar-array")?.getObjectByName("Panels")?.add(new Group());
    const outdoor = runCamp(camp({ panelsSanded: true }), 0.25, buildOutdoor(models));
    const skin = (part(outdoor, "Panels") as Mesh).material as MeshStandardMaterial;
    expect(skin.emissive.getHex()).toBe(0x8a6234);
    expect(skin).not.toBe((models.get("solar-array")?.getObjectByName("Panels") as Mesh).material);
    runCamp(mission, 0.25, outdoor);
    expect(skin.emissive.getHex()).toBe(0);
  });

  it("shows the viper only while a snake is about", () => {
    const outdoor = runCamp(mission, 0.25);
    const viper = outdoor.scene.getObjectByName("viper")!;
    expect(viper.visible).toBe(false);
    runCamp({ ...mission, snake: { day: 1, until: 900, recalled: [] } }, 0.25, outdoor);
    expect(viper.visible).toBe(true);
    expect(viper.position.y).toBe(heightAt(viper.position.x, viper.position.z));
  });

  it("closes the sand of a storm in over a few seconds, the sky the colour of the fog", () => {
    const storm = { ...mission, minute: 12 * 60, storm: { day: 1, until: 900 } };
    const outdoor = runCamp(storm, 1);
    const fog = outdoor.scene.fog as Fog;
    expect(fog.far).toBeLessThan(380);
    expect(fog.far).toBeGreaterThan(80);
    runCamp(storm, 5, outdoor);
    expect(fog.far).toBe(80);
    expect((outdoor.scene.background as Color).getHex()).toBe(fog.color.getHex());
  });

  it("lights the camp as the sun goes over the day", () => {
    const outdoor = runCamp({ ...mission, minute: 12 * 60 + 45 }, 0.25);
    const sun = outdoor.scene.children.find((child) => child.type === "DirectionalLight") as DirectionalLight;
    expect(sun.intensity).toBeCloseTo(3);
    runCamp({ ...mission, minute: 6 * 60 + 20 }, 0.25, outdoor);
    expect(sun.intensity).toBeLessThan(2);
    expect(sun.color.b).toBeLessThan(sun.color.r);
  });
});
