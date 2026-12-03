import { type Material, Mesh, MeshBasicMaterial, type Object3D, PlaneGeometry, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import {
  buildCockpitScene,
  facingPose,
  findScreen,
  fitScreens,
  mountDevices,
  type ScreenMaterials,
  seatPosition,
} from "./cockpit";
import { SCREEN_NAMES } from "./screens";
import { fakeModels } from "./testModels";

function fakeDevices(): { cockpit: Object3D; tv: Object3D; minitel: Object3D } {
  const models = fakeModels();
  const pick = (name: "cockpit" | "crt-tv" | "minitel") => models.get(name) as Object3D;
  return { cockpit: pick("cockpit"), tv: pick("crt-tv"), minitel: pick("minitel") };
}

/** The fake cockpit with its TVs and Minitel in place. */
function fakeCockpit(): Object3D {
  const { cockpit, tv, minitel } = fakeDevices();
  mountDevices(cockpit, tv, minitel);
  return cockpit;
}

function fakeMaterials(): ScreenMaterials {
  const entries = SCREEN_NAMES.map((name): [string, Material] => [name, new MeshBasicMaterial({ name })]);
  return Object.fromEntries(entries) as ScreenMaterials;
}

describe("mountDevices", () => {
  it("sets a TV on every monitor mount and the Minitel on its own", () => {
    const cockpit = fakeCockpit();
    for (const name of SCREEN_NAMES) {
      const device = cockpit.getObjectByName(name)?.parent;
      expect(device?.parent?.name).toBe(name.replace("Screen_", "Mount_"));
      expect(device?.name).toBe(name === "Screen_Minitel" ? "minitel" : "crt-tv");
    }
  });

  it("shares one TV model between all the monitors", () => {
    const { cockpit, tv, minitel } = fakeDevices();
    mountDevices(cockpit, tv, minitel);
    const glass = tv.getObjectByName("Screen") as Mesh;
    expect(glass.name).toBe("Screen");
    expect(findScreen(cockpit, "Screen_Drone").geometry).toBe(glass.geometry);
    expect(findScreen(cockpit, "Screen_Aux_2").geometry).toBe(glass.geometry);
  });

  it("fails clearly when a mount is missing from the cockpit", () => {
    const { cockpit, tv, minitel } = fakeDevices();
    cockpit.getObjectByName("Mount_Alerts")?.removeFromParent();
    expect(() => mountDevices(cockpit, tv, minitel)).toThrow("Model cockpit has no node named Mount_Alerts");
  });

  it("fails clearly when a device has no glass", () => {
    const { cockpit, tv, minitel } = fakeDevices();
    minitel.getObjectByName("Screen")?.removeFromParent();
    expect(() => mountDevices(cockpit, tv, minitel)).toThrow("Model minitel has no node named Screen");
  });
});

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
