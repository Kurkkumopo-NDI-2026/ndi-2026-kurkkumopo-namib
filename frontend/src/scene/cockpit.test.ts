import { type Material, type Mesh, MeshBasicMaterial, type Object3D } from "three";
import { describe, expect, it } from "vitest";
import { buildCockpitScene, fitScreens, type ScreenMaterials, seatPosition } from "./cockpit";
import { SCREEN_NAMES } from "./screens";
import { fakeModels } from "./testModels";

function fakeCockpit(): Object3D {
  return fakeModels().get("cockpit") as Object3D;
}

function fakeMaterials(): ScreenMaterials {
  const entries = SCREEN_NAMES.map((name): [string, Material] => [name, new MeshBasicMaterial({ name })]);
  return Object.fromEntries(entries) as ScreenMaterials;
}

describe("fitScreens", () => {
  it("gives each monitor its own picture", () => {
    const cockpit = fakeCockpit();
    const materials = fakeMaterials();
    fitScreens(cockpit, materials);
    for (const name of SCREEN_NAMES) {
      expect((cockpit.getObjectByName(name) as Mesh).material).toBe(materials[name]);
    }
  });

  it("leaves the rest of the cockpit untouched", () => {
    const cockpit = fakeCockpit();
    const body = cockpit.getObjectByName("cockpit_Body") as Mesh;
    const before = body.material;
    fitScreens(cockpit, fakeMaterials());
    expect(body.material).toBe(before);
  });

  it("fails clearly when a monitor is missing from the model", () => {
    const cockpit = fakeCockpit();
    cockpit.getObjectByName("Screen_Minitel")?.removeFromParent();
    expect(() => fitScreens(cockpit, fakeMaterials())).toThrow("no node named Screen_Minitel");
  });

  it("refuses a monitor that is not a mesh", () => {
    const cockpit = fakeCockpit();
    const seat = cockpit.getObjectByName("Seat_Camera") as Object3D;
    cockpit.getObjectByName("Screen_Drone")?.removeFromParent();
    seat.name = "Screen_Drone";
    expect(() => fitScreens(cockpit, fakeMaterials())).toThrow("Screen_Drone is not a mesh");
  });
});

describe("seatPosition", () => {
  it("reads the head position from the model", () => {
    expect(seatPosition(fakeCockpit()).toArray()).toEqual([0, 1.25, 0]);
  });
});

describe("buildCockpitScene", () => {
  it("contains the cockpit and its lights", () => {
    const cockpit = fakeCockpit();
    const scene = buildCockpitScene(cockpit);
    expect(scene.children).toContain(cockpit);
    expect(scene.children.filter((child) => child.type.endsWith("Light"))).toHaveLength(3);
  });
});
