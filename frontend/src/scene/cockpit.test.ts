import { type Material, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  buildCockpitScene,
  facingPose,
  findScreen,
  fitScreens,
  mountDevices,
  SCREEN_DEVICES,
  type ScreenMaterials,
  seatPosition,
} from "./cockpit";
import type { ModelName } from "./assets";
import { MOUNTED_SCREENS } from "./screens";
import { fakeModels } from "./testModels";

/** The fake cockpit and a picker of fresh copies of the fake devices. */
function fakeDevices(): { cockpit: Object3D; models: Map<ModelName, Object3D>; pick: (model: ModelName) => Object3D } {
  const models = fakeModels();
  return { cockpit: models.get("cockpit") as Object3D, models, pick: (model) => (models.get(model) as Object3D).clone() };
}

/** The fake cockpit with its TVs and Minitel in place. */
function fakeCockpit(): Object3D {
  const { cockpit, pick } = fakeDevices();
  mountDevices(cockpit, pick);
  return cockpit;
}

function fakeMaterials(): ScreenMaterials {
  const entries = MOUNTED_SCREENS.map((name): [string, Material] => [name, new MeshBasicMaterial({ name })]);
  return Object.fromEntries(entries) as ScreenMaterials;
}

describe("mountDevices", () => {
  it("sets the device of every monitor on its mount", () => {
    const cockpit = fakeCockpit();
    for (const name of MOUNTED_SCREENS) {
      const device = cockpit.getObjectByName(name)?.parent;
      expect(device?.parent?.name).toBe(name.replace("Screen_", "Mount_"));
      expect(device?.name).toBe(SCREEN_DEVICES[name]);
    }
  });

  it("puts the Minitel on the desk and mixes the three TV models on the wall", () => {
    expect(SCREEN_DEVICES.Screen_Minitel).toBe("minitel");
    const wall = MOUNTED_SCREENS.filter((name) => name !== "Screen_Minitel").map((name) => SCREEN_DEVICES[name]);
    expect(new Set(wall)).toEqual(new Set(["crt-tv", "television-01", "television-02"]));
  });

  it("shares one loaded model between the monitors that use it", () => {
    const { cockpit, models, pick } = fakeDevices();
    mountDevices(cockpit, pick);
    const glass = models.get("crt-tv")?.getObjectByName("Screen") as Mesh;
    expect(glass.name).toBe("Screen");
    expect(findScreen(cockpit, "Screen_Drone").geometry).toBe(glass.geometry);
    expect(findScreen(cockpit, "Screen_Alerts").geometry).toBe(glass.geometry);
  });

  it("fails clearly when a mount is missing from the cockpit", () => {
    const { cockpit, pick } = fakeDevices();
    cockpit.getObjectByName("Mount_Alerts")?.removeFromParent();
    expect(() => mountDevices(cockpit, pick)).toThrow("Model cockpit has no node named Mount_Alerts");
  });

  it("fails clearly when a device has no glass", () => {
    const { cockpit, models, pick } = fakeDevices();
    models.get("minitel")?.getObjectByName("Screen")?.removeFromParent();
    expect(() => mountDevices(cockpit, pick)).toThrow("Model minitel has no node named Screen");
  });
});

describe("fitScreens", () => {
  it("gives each monitor its own picture", () => {
    const cockpit = fakeCockpit();
    const materials = fakeMaterials();
    fitScreens(cockpit, materials);
    for (const name of MOUNTED_SCREENS) {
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

describe("findScreen", () => {
  it("returns the glass of the named monitor", () => {
    expect(findScreen(fakeCockpit(), "Screen_Alerts").name).toBe("Screen_Alerts");
  });
});

describe("facingPose", () => {
  function glass(width: number, height: number): Mesh {
    return new Mesh(new PlaneGeometry(width, height));
  }

  it("stands straight in front of the glass", () => {
    const screen = glass(2, 1);
    screen.position.set(0, 2, -3);
    const pose = facingPose(screen, 60, 2);
    expect(pose.position.x).toBeCloseTo(0);
    expect(pose.position.y).toBeCloseTo(2);
    expect(pose.position.z).toBeGreaterThan(-3);
    expect(pose.quaternion.angleTo(screen.quaternion)).toBeCloseTo(0);
  });

  it("backs off just enough to see the whole height", () => {
    const pose = facingPose(glass(2, 1), 90, 2);
    expect(pose.position.z).toBeCloseTo(0.5);
  });

  it("backs off further when the view is narrower than the glass", () => {
    const pose = facingPose(glass(2, 1), 90, 1);
    expect(pose.position.z).toBeCloseTo(1);
  });

  it("follows a monitor that is turned and tilted", () => {
    const screen = glass(1, 1);
    screen.position.set(-2, 1, -2);
    screen.rotation.set(0.2, 0.6, 0);
    const pose = facingPose(screen, 90, 1);
    const normal = new Vector3(0, 0, 1).applyQuaternion(screen.quaternion);
    const offset = pose.position.clone().sub(screen.position);
    expect(offset.length()).toBeCloseTo(0.5);
    expect(offset.normalize().dot(normal)).toBeCloseTo(1);
  });

  it("accounts for the size of a scaled monitor", () => {
    const screen = glass(1, 1);
    screen.scale.setScalar(3);
    expect(facingPose(screen, 90, 1).position.z).toBeCloseTo(1.5);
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
