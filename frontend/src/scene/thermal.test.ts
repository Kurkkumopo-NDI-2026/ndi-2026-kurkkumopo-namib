import { Color, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, PerspectiveCamera, type Fog } from "three";
import { describe, expect, it } from "vitest";
import { type Machine, type MachineId, type MissionState, startMission } from "../game/state";
import { buildOutdoor } from "./outdoor";
import { campHeat, createThermal, heatOf, heatOfPart, KEEP_AS_DRAWN, paintHeat, sandHeat } from "./thermal";
import { fakeModels } from "./testModels";

const dawn = startMission(1);
const afternoon: MissionState = { ...dawn, minute: 14 * 60 };
const night: MissionState = { ...dawn, minute: 2 * 60 };

function withMachine(id: MachineId, change: Partial<Machine>, mission: MissionState = afternoon): MissionState {
  return { ...mission, machines: { ...mission.machines, [id]: { ...mission.machines[id], ...change } } };
}

describe("sandHeat", () => {
  it("is warm in the afternoon and cold at night", () => {
    expect(sandHeat(afternoon)).toBeCloseTo(0.42);
    expect(sandHeat(night)).toBeLessThan(0.15);
    expect(sandHeat(night)).toBeGreaterThan(0);
  });
});

describe("heatOf", () => {
  it("makes a running machine stand out from the sand, even in the afternoon", () => {
    expect(heatOf("drone1", afternoon)).toBeGreaterThan(sandHeat(afternoon) + 0.3);
    expect(heatOf("scout", night)).toBe(heatOf("scout", afternoon));
  });

  it("is warm while a machine charges, barely warmer than the sand when it waits, cooling once broken", () => {
    expect(heatOf("mule", withMachine("mule", { battery: 60 }))).toBe(0.6);
    expect(heatOf("mule", afternoon)).toBeCloseTo(sandHeat(afternoon) + 0.05);
    expect(heatOf("scout", withMachine("scout", { status: "down" }))).toBe(0.4);
  });
});

describe("campHeat", () => {
  it("shows the tent, the battery shelter and the viper warm, the shelter hot with the generator on", () => {
    expect(campHeat("tent-lab", night)).toBe(0.7);
    expect(campHeat("viper", night)).toBe(0.85);
    expect(campHeat("battery", night)).toBe(0.65);
    expect(campHeat("battery", { ...night, camp: { ...night.camp, generatorOn: true } })).toBe(0.95);
  });

  it("leaves the rest at the heat of the sand, the panels warmer and the water cooler in the sun", () => {
    expect(campHeat("rock-a", afternoon)).toBeCloseTo(sandHeat(afternoon));
    expect(campHeat("solar-array", afternoon)).toBeGreaterThan(sandHeat(afternoon));
    expect(campHeat("water-tank", afternoon)).toBeLessThan(sandHeat(afternoon));
    expect(campHeat("solar-array", night)).toBeCloseTo(sandHeat(night));
  });
});

describe("heatOfPart", () => {
  it("reads the heat of a machine, of the sand, or of the camp by the name of the owner", () => {
    expect(heatOfPart("drone1", afternoon)).toBe(heatOf("drone1", afternoon));
    expect(heatOfPart("Terrain", night)).toBe(sandHeat(night));
    expect(heatOfPart("tent-lab", night)).toBe(0.7);
  });
});

describe("paintHeat", () => {
  it("writes the heat in the brightness of the material, mostly glowing, a little lit", () => {
    const material = new MeshLambertMaterial();
    paintHeat(material, 0.8);
    expect(material.emissive.r).toBeCloseTo(0.52);
    expect(material.color.g).toBeCloseTo(0.28);
  });
});

describe("createThermal", () => {
  function setup() {
    const outdoor = buildOutdoor(fakeModels());
    const camera = new PerspectiveCamera();
    const label = new Mesh(undefined, new MeshBasicMaterial());
    camera.add(label);
    const marks = new Group();
    marks.name = KEEP_AS_DRAWN;
    const mark = new Mesh(undefined, new MeshBasicMaterial());
    marks.add(mark);
    outdoor.scene.add(camera, marks);
    return { scene: outdoor.scene, thermal: createThermal(outdoor.scene), label, mark };
  }

  it("swaps every part of the scene to a heat material, the same for all the parts of one thing", () => {
    const { scene, thermal } = setup();
    const terrain = scene.getObjectByName("Terrain") as Mesh;
    const sand = terrain.material;
    thermal.show(true, night);
    const heat = terrain.material as MeshLambertMaterial;
    expect(heat).toBeInstanceOf(MeshLambertMaterial);
    expect(heat.emissive.r).toBeCloseTo(sandHeat(night) * 0.65);
    const drone = scene.getObjectByName("drone1") as Group;
    const parts = drone.children.map((child) => (child as Mesh).material);
    expect(new Set(parts).size).toBe(1);
    expect((parts[0] as MeshLambertMaterial).emissive.r).toBeCloseTo(0.9 * 0.65);
    thermal.show(false, night);
    expect(terrain.material).toBe(sand);
  });

  it("leaves the marks of Dune 7 and what hangs on the camera as drawn", () => {
    const { thermal, label, mark } = setup();
    const labelLook = label.material;
    const markLook = mark.material;
    thermal.show(true, night);
    expect(label.material).toBe(labelLook);
    expect(mark.material).toBe(markLook);
  });

  it("clears the fog and turns the sky cold while on, and gives them back after", () => {
    const { scene, thermal } = setup();
    const fog = scene.fog as Fog;
    const sky = scene.background as Color;
    thermal.show(true, afternoon);
    (scene.background as Color).set(0xffffff);
    thermal.show(true, afternoon);
    expect(scene.fog).toBeNull();
    expect((scene.background as Color).r).toBeCloseTo(0.03);
    thermal.show(false, afternoon);
    expect(scene.fog).toBe(fog);
    expect(scene.background).toBe(sky);
  });
});
