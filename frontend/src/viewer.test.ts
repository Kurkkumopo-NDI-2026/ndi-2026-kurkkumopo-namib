import {
  type Camera,
  type Mesh,
  type Object3D,
  type PerspectiveCamera,
  type Scene,
  type ShaderMaterial,
  Vector3,
} from "three";
import { describe, expect, it } from "vitest";
import { SCREEN_NAMES } from "./scene/screens";
import { fakeModels } from "./scene/testModels";
import { LOOK_LIMITS } from "./view/look";
import { createViewer, type Renderer } from "./viewer";
import type { Command } from "./game/commands";
import { startMission } from "./game/state";

interface Pass {
  readonly scene: Scene;
  readonly camera: Camera;
  readonly target: string;
  readonly viewport: string;
  readonly autoClear: boolean;
}

function fakeRenderer(): { renderer: Renderer; passes: Pass[]; log: string[] } {
  const passes: Pass[] = [];
  const log: string[] = [];
  let target = "screen";
  let viewport = "";
  const renderer: Renderer = {
    autoClear: true,
    setSize: (width, height) => log.push(`size ${width}x${height}`),
    setRenderTarget: (renderTarget) => {
      target = renderTarget ? `target ${renderTarget.width}x${renderTarget.height}` : "screen";
    },
    setViewport: (...rect) => {
      viewport = rect.join(",");
    },
    clearDepth: () => log.push("clearDepth"),
    render: (scene, camera) => {
      passes.push({ scene, camera, target, viewport, autoClear: renderer.autoClear });
    },
  };
  return { renderer, passes, log };
}

/** A canvas whose pen takes any style and draws nothing but the texts, written down in `texts`. */
function fakeCanvas(texts: string[] = []): HTMLCanvasElement {
  const write = (text: string) => texts.push(text);
  const pen = new Proxy({}, { get: (_, name) => (name === "fillText" ? write : () => undefined) });
  return { getContext: () => pen } as unknown as HTMLCanvasElement;
}

/** Fake models, with the drone monitor in front of the seat and the minitel off to the right. */
function wall() {
  const models = fakeModels();
  models.get("cockpit")?.getObjectByName("Mount_Drone")?.position.set(0, 1.25, -3);
  models.get("cockpit")?.getObjectByName("Mount_Minitel")?.position.set(2, 1.25, -3);
  return models;
}

function setup(models = wall()) {
  const fake = fakeRenderer();
  const orders: Command[] = [];
  const messages: string[] = [];
  const viewer = createViewer(
    models,
    fake.renderer,
    fakeCanvas,
    (command) => orders.push(command),
    (text) => messages.push(text),
  );
  viewer.resize(1600, 900);
  return { ...fake, viewer, orders, messages };
}

const mission = startMission(1);

describe("createViewer", () => {
  it("films the camp with the drone, then draws the cockpit, then the holograms on top", () => {
    const { viewer, passes, log } = setup();
    viewer.render(1, mission);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "screen", "screen"]);
    expect(passes[1].viewport).toBe("0,0,1600,900");
    expect(passes[2].viewport).toBe("24,760,348,116");
    expect(passes.map((pass) => pass.autoClear)).toEqual([true, true, false]);
    expect(log).toContain("clearDepth");
  });

  it("leaves the renderer ready for the next frame", () => {
    const { viewer, renderer, passes } = setup();
    viewer.render(1, mission);
    viewer.render(2, mission);
    expect(renderer.autoClear).toBe(true);
    expect(passes).toHaveLength(6);
  });

  it("puts a live picture on every monitor of the cockpit", () => {
    const { viewer, passes } = setup();
    viewer.render(3, mission);
    const room = passes[1].scene;
    for (const name of SCREEN_NAMES) {
      const glass = room.getObjectByName(name) as Mesh;
      expect((glass.material as ShaderMaterial).uniforms.uTime.value).toBe(3);
    }
  });

  it("shows the drone feed on the drone TV only", () => {
    const { viewer, passes } = setup();
    viewer.render(0, mission);
    const room = passes[1].scene;
    const picture = (name: string) => ((room.getObjectByName(name) as Mesh).material as ShaderMaterial).uniforms.uMap.value;
    expect(picture("Screen_Drone").isRenderTargetTexture).toBe(true);
    expect(picture("Screen_Minitel").isCanvasTexture).toBe(true);
  });

  it("sits the player at the seat, facing the monitor wall", () => {
    const { viewer, passes } = setup();
    viewer.render(0, mission);
    const eye = passes[1].camera as PerspectiveCamera;
    expect(eye.position.toArray()).toEqual([0, 1.25, 0]);
    expect(eye.rotation.y).toBe(0);
    expect(eye.aspect).toBeCloseTo(1600 / 900);
  });

  it("turns the head without ever moving the seat", () => {
    const { viewer, passes } = setup();
    viewer.look(-200, 0);
    viewer.look(-100000, 100000);
    viewer.render(0, mission);
    const eye = passes[1].camera as PerspectiveCamera;
    expect(eye.rotation.y).toBe(LOOK_LIMITS.yaw);
    expect(eye.rotation.x).toBeCloseTo(0.1 - LOOK_LIMITS.down);
    expect(eye.position.toArray()).toEqual([0, 1.25, 0]);
  });

  it("shows the mission on the switchboard of the desk", () => {
    const { viewer, passes } = setup();
    const asleep = { ...mission, devices: { ...mission.devices, lab: { ...mission.devices.lab, standby: true } } };
    viewer.render(0, asleep);
    const lab = passes[1].scene.getObjectByName("Control_lab") as Object3D;
    expect(lab.children[2].rotation.x).toBeCloseTo(0.45);
  });

  it("resizes the picture with the window", () => {
    const { viewer, log, passes } = setup();
    viewer.resize(800, 800);
    viewer.render(0, mission);
    expect(log).toContain("size 800x800");
    expect((passes[1].camera as PerspectiveCamera).aspect).toBe(1);
    expect(passes[2].viewport).toBe("24,660,348,116");
  });
});

describe("focusing a monitor", () => {
  function eyeOf(passes: Pass[]): PerspectiveCamera {
    const cockpitPasses = passes.filter((pass) => pass.target === "screen" && pass.autoClear);
    return cockpitPasses.at(-1)?.camera as PerspectiveCamera;
  }

  it("tells which monitor is under the centre of the view", () => {
    const { viewer } = setup();
    expect(viewer.render(0, mission).aim).toBe("Vue drone");
    viewer.look(0, -100000);
    expect(viewer.render(1, mission).aim).toBe("");
  });

  it("opens the clicked monitor behind a burst of glitch", () => {
    const { viewer, passes } = setup();
    viewer.render(10, mission);
    viewer.click(0, 0);
    expect(viewer.render(10.06, mission)).toMatchObject({ focused: null, aim: "" });
    expect(viewer.render(10.06, mission).glitch).toBeCloseTo(0.5);
    expect(viewer.render(10.13, mission)).toMatchObject({ focused: "Screen_Drone", aim: "" });
    expect(viewer.render(10.13, mission).glitch).toBeGreaterThan(0.95);
    expect(viewer.render(12, mission)).toEqual({ glitch: 0, focused: "Screen_Drone", aim: "" });
    passes.length = 0;
    viewer.render(12, mission);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "screen"]);
  });

  it("draws the cockpit off screen and tears it apart while the view changes", () => {
    const { viewer, passes } = setup();
    viewer.render(10, mission);
    viewer.click(0, 0);
    passes.length = 0;
    viewer.render(10.06, mission);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "target 1600x900", "screen"]);
    const tear = passes[2].scene.children[0] as Mesh;
    const { uAmount, uPicture, uTime } = (tear.material as ShaderMaterial).uniforms;
    expect(uAmount.value).toBeCloseTo(0.5);
    expect(uTime.value).toBe(10.06);
    expect(uPicture.value.isRenderTargetTexture).toBe(true);
  });

  it("drops the holograms while the picture is broken", () => {
    const { viewer, passes } = setup();
    viewer.render(10, mission);
    viewer.click(-0.9, -0.9);
    viewer.click(0, 0);
    passes.length = 0;
    viewer.render(10.2, mission);
    expect(passes.every((pass) => pass.autoClear)).toBe(true);
  });

  it("fills the view with the monitor, seen straight on", () => {
    const { viewer, passes } = setup();
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    const eye = eyeOf(passes);
    expect(eye.position.x).toBeCloseTo(0);
    expect(eye.position.y).toBeCloseTo(1.25);
    expect(eye.position.z).toBeCloseTo(-2.5 + 1 / Math.tan((58 * Math.PI) / 360));
    expect(eye.rotation.x).toBeCloseTo(0);
  });

  it("opens the monitor under the pointer when the click is off centre", () => {
    const { viewer } = setup();
    viewer.render(0, mission);
    viewer.click(0.92, 0);
    expect(viewer.render(5, mission).focused).toBe("Screen_Minitel");
  });

  it("does nothing when the click misses every monitor", () => {
    const { viewer } = setup();
    viewer.render(0, mission);
    viewer.click(-0.9, -0.9);
    expect(viewer.render(5, mission)).toEqual({ glitch: 0, focused: null, aim: "Vue drone" });
  });

  it("keeps the head still while a monitor fills the view", () => {
    const { viewer, passes } = setup();
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.look(-500, 0);
    viewer.render(5, mission);
    viewer.leave();
    viewer.render(10, mission);
    expect(eyeOf(passes).rotation.y).toBe(0);
  });

  it("goes back to the seat on the next click, through the glitch again", () => {
    const { viewer, passes } = setup();
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    viewer.click(0, 0);
    expect(viewer.render(5.05, mission).focused).toBe("Screen_Drone");
    expect(viewer.render(7, mission)).toEqual({ glitch: 0, focused: null, aim: "Vue drone" });
    expect(eyeOf(passes).position.toArray()).toEqual([0, 1.25, 0]);
    expect(passes.slice(-3).map((pass) => pass.autoClear)).toEqual([true, true, false]);
  });

  it("goes back to the seat when asked to leave", () => {
    const { viewer } = setup();
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    viewer.leave();
    expect(viewer.render(7, mission).focused).toBeNull();
  });

  it("takes no key while seated or on another monitor than the Minitel", () => {
    const { viewer } = setup();
    viewer.render(0, mission);
    expect(viewer.type("a")).toBe(false);
    viewer.click(0, 0);
    viewer.render(5, mission);
    expect(viewer.type("a")).toBe(false);
  });

  it("opens a monitor at once when asked, without the glitch", () => {
    const { viewer } = setup();
    viewer.focusOn("Screen_Minitel");
    expect(viewer.render(0, mission)).toEqual({ glitch: 0, focused: "Screen_Minitel", aim: "" });
    expect(viewer.type("a")).toBe(true);
    viewer.leave();
    expect(viewer.render(1, mission).focused).toBeNull();
  });

  it("ignores clicks while the picture is broken", () => {
    const { viewer } = setup();
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(0.2, mission);
    viewer.click(0, 0);
    expect(viewer.render(5, mission).focused).toBe("Screen_Drone");
  });
});

describe("typing on the Minitel", () => {
  function setupMinitel() {
    const texts: string[] = [];
    const canvas = () => fakeCanvas(texts);
    const viewer = createViewer(wall(), fakeRenderer().renderer, canvas, () => undefined, () => undefined);
    viewer.resize(1600, 900);
    viewer.render(0, mission);
    viewer.click(0.92, 0);
    return { viewer, texts };
  }

  it("waits for the Minitel to fill the view", () => {
    const { viewer } = setupMinitel();
    viewer.render(0.1, mission);
    expect(viewer.type("a")).toBe(false);
  });

  it("writes the typed keys on its tube, and leaves the other keys alone", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5, mission);
    expect(viewer.type("a")).toBe(true);
    expect(viewer.type(" ")).toBe(true);
    expect(viewer.type("Tab")).toBe(false);
    viewer.render(5, mission);
    expect(texts.at(-2)).toBe("> A _");
  });

  it("tells the messages sent to MIRA, and writes what she says unprompted", () => {
    const { viewer, messages } = setup();
    viewer.render(0, mission);
    viewer.click(0.92, 0);
    viewer.render(5, mission);
    for (const key of [..."etat", "Enter"]) {
      viewer.type(key);
    }
    expect(messages).toEqual(["ETAT"]);
    const { viewer: other, texts } = setupMinitel();
    other.say(["JE SUIS MIRA."]);
    other.render(10, mission);
    expect(texts).toContain("MIRA> JE SUIS MIRA.");
  });

  it("keeps talking while the player is elsewhere", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5, mission);
    viewer.leave();
    viewer.render(50, mission);
    viewer.render(52, mission);
    expect(texts.join(" ")).toContain("TOUJOURS LA ?");
    expect(viewer.type("a")).toBe(false);
  });
});

describe("working the switchboard", () => {
  /**
   * Fake models with the Minitel on the desk, as in the cockpit, and its glass shrunk to the size of a real one.
   * The other TVs hang high on the wall, out of the way.
   */
  function desk() {
    const models = fakeModels();
    for (const name of ["Checklist", "Metrics", "Alerts", "Aux_1", "Aux_2"]) {
      models.get("cockpit")?.getObjectByName(`Mount_${name}`)?.position.set(0, 5, -3);
    }
    models.get("cockpit")?.getObjectByName("Mount_Drone")?.position.set(0, 1.25, -3);
    models.get("cockpit")?.getObjectByName("Mount_Minitel")?.position.set(0, 0.75, -0.8);
    models.get("minitel")?.getObjectByName("Screen")?.scale.setScalar(0.2);
    return models;
  }

  /** Where a point of the room falls in the view, from -1 to 1 on both axes. */
  function pointOf(passes: Pass[], name: string, offset = new Vector3()) {
    const room = passes[1].scene;
    const point = (room.getObjectByName(name) as Object3D).localToWorld(offset);
    return point.project(passes[1].camera);
  }

  function setupDesk() {
    const fake = setup(desk());
    fake.viewer.look(0, 200);
    fake.viewer.render(0, mission);
    return fake;
  }

  it("works the control under the pointer instead of opening a monitor", () => {
    const { viewer, passes, orders } = setupDesk();
    const climate = pointOf(passes, "Control_climate");
    viewer.click(climate.x, climate.y);
    expect(orders).toEqual([{ type: "standby", device: "climate", standby: true }]);
    expect(viewer.render(5, mission).focused).toBeNull();
  });

  it("sends the order for the mission as last drawn", () => {
    const { viewer, passes, orders } = setupDesk();
    const asleep = { ...mission, devices: { ...mission.devices, climate: { ...mission.devices.climate, standby: true } } };
    viewer.render(1, asleep);
    const climate = pointOf(passes, "Control_climate");
    viewer.click(climate.x, climate.y);
    expect(orders).toEqual([{ type: "standby", device: "climate", standby: false }]);
  });

  it("tells what a click on the control under the reticle would do", () => {
    const { viewer, passes } = setup(desk());
    viewer.render(0, mission);
    const control = passes[1].scene.getObjectByName("Control_climate") as Object3D;
    const to = control.getWorldPosition(new Vector3()).sub(new Vector3(0, 1.25, 0));
    const yaw = Math.atan2(-to.x, -to.z);
    const pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)) - 0.1;
    viewer.look(-yaw / 0.0022, -pitch / 0.0022);
    expect(viewer.render(1, mission).aim).toBe("Climatisation cockpit : mettre en veille");
  });

  it("reaches the map console left of the desk within the look limits, and opens it", () => {
    const { viewer, passes } = setup(desk());
    viewer.render(0, mission);
    const glass = passes[1].scene.getObjectByName("Screen_Map") as Object3D;
    const to = glass.getWorldPosition(new Vector3()).sub(new Vector3(0, 1.25, 0));
    const yaw = Math.atan2(-to.x, -to.z);
    const pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)) - 0.1;
    expect(yaw).toBeGreaterThan(0);
    expect(yaw).toBeLessThan(LOOK_LIMITS.yaw - 0.15);
    expect(-pitch).toBeLessThan(LOOK_LIMITS.down);
    viewer.look(-yaw / 0.0022, -pitch / 0.0022);
    expect(viewer.render(1, mission).aim).toBe("Carte");
    viewer.click(0, 0);
    expect(viewer.render(5, mission).focused).toBe("Screen_Map");
  });

  it("does nothing on the panel between the controls", () => {
    const { viewer, passes, orders } = setupDesk();
    const bare = pointOf(passes, "Switchboard_Power", new Vector3(-0.22, 0.03, -0.03));
    viewer.click(bare.x, bare.y);
    expect(orders).toEqual([]);
    expect(viewer.render(5, mission).focused).toBeNull();
  });

  it("sends nothing before the mission was ever drawn", () => {
    const drawn = setup(desk());
    drawn.viewer.render(0, mission);
    const climate = pointOf(drawn.passes, "Control_climate");
    const { viewer, orders } = setup(desk());
    viewer.click(climate.x, climate.y);
    expect(orders).toEqual([]);
    viewer.render(0, mission);
    viewer.click(climate.x, climate.y);
    expect(orders).toHaveLength(1);
  });
});

describe("choosing on the Alerts screen", () => {
  const storm = {
    ...mission,
    crises: [
      {
        id: 7,
        kind: "sandstorm" as const,
        title: "Tempête de sable",
        options: [
          { label: "Rappeler les robots", cost: "Objectif du jour en retard" },
          { label: "Continuer", cost: "Robots exposés" },
        ],
        secondsLeft: 30,
      },
    ],
  };

  /** The Alerts screen open in full view, the drone TV out of the way. */
  function setupAlerts() {
    const models = fakeModels();
    models.get("cockpit")?.getObjectByName("Mount_Drone")?.position.set(0, 5, -3);
    models.get("cockpit")?.getObjectByName("Mount_Alerts")?.position.set(0, 1.25, -3);
    const fake = setup(models);
    fake.viewer.render(0, storm);
    fake.viewer.click(0, 0);
    return fake;
  }

  it("shows the open crisis on the Alerts screen, and the mission on the other tools", () => {
    const texts: string[] = [];
    const canvas = () => fakeCanvas(texts);
    const viewer = createViewer(wall(), fakeRenderer().renderer, canvas, () => undefined, () => undefined);
    viewer.render(0, storm);
    expect(texts).toEqual(expect.arrayContaining(["CRISE  TEMPETE DE SABLE", "1 RAPPELER LES ROBOTS", "MACHINES"]));
    viewer.render(0.5, storm);
    expect(texts.filter((text) => text === "MACHINES")).toHaveLength(1);
  });

  it("picks an option of the open crisis by its rank", () => {
    const { viewer, orders } = setupAlerts();
    expect(viewer.render(5, storm).focused).toBe("Screen_Alerts");
    expect(viewer.type("2")).toBe(true);
    expect(orders).toEqual([{ type: "choose", crisis: 7, option: 1 }]);
  });

  it("leaves alone the keys past the last option and the other keys", () => {
    const { viewer, orders } = setupAlerts();
    viewer.render(5, storm);
    expect(viewer.type("3")).toBe(false);
    expect(viewer.type("a")).toBe(false);
    expect(orders).toEqual([]);
  });

  it("takes no key without an open crisis, nor before the screen fills the view", () => {
    const { viewer, orders } = setupAlerts();
    viewer.render(0.1, storm);
    expect(viewer.type("1")).toBe(false);
    viewer.render(5, mission);
    expect(viewer.type("1")).toBe(false);
    expect(orders).toEqual([]);
  });
});

describe("following a machine on the drone screen", () => {
  function setupDrone() {
    const texts: string[] = [];
    const canvas = () => fakeCanvas(texts);
    const fake = fakeRenderer();
    const viewer = createViewer(wall(), fake.renderer, canvas, () => undefined, () => undefined);
    viewer.resize(1600, 900);
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    return { viewer, texts, passes: fake.passes };
  }

  it("films the camp at first, and shows the keys to follow a machine", () => {
    const { texts } = setupDrone();
    expect(texts).toContain("CAMP : 2 MACHINES DEHORS SUR 4");
    expect(texts).toContain("[1 CAMP]  2 MULE  3 CH2019  4 DRONE 1  5 DRONE 2");
  });

  it("follows the machine picked by its key, from behind and above it", () => {
    const { viewer, texts, passes } = setupDrone();
    expect(viewer.type("2")).toBe(true);
    for (let seconds = 5.5; seconds <= 15; seconds += 0.5) {
      viewer.render(seconds, mission);
    }
    expect(texts).toContain("MULE QRX16 : AU CAMP, EN ATTENTE");
    expect(texts).toContain("1 CAMP  [2 MULE]  3 CH2019  4 DRONE 1  5 DRONE 2");
    const camera = passes.at(-2)?.camera as PerspectiveCamera;
    expect(camera.position.x).toBeCloseTo(3.5 - Math.sin(0.5) * 9, 1);
    expect(camera.position.y).toBeCloseTo(6, 1);
    expect(camera.position.z).toBeCloseTo(7 - Math.cos(0.5) * 9, 1);
  });

  it("goes back to the camp on 1, and leaves the other keys alone", () => {
    const { viewer, texts } = setupDrone();
    viewer.type("3");
    viewer.render(6, mission);
    expect(texts).toContain("CH2019 : RONDE AUTOUR DU CAMP");
    expect(viewer.type("1")).toBe(true);
    expect(viewer.type("6")).toBe(false);
    viewer.render(7, mission);
    expect(texts.at(-1)).toBe("[1 CAMP]  2 MULE  3 CH2019  4 DRONE 1  5 DRONE 2");
  });

  it("shows for a while what just changed: a machine sent out, then the panels folded", () => {
    const { viewer, texts, passes } = setupDrone();
    const out = { ...mission, machines: { ...mission.machines, mule: { ...mission.machines.mule, deployed: true } } };
    viewer.render(6, out);
    expect(texts).toContain("MULE QRX16 : RONDE DANS LES DUNES");
    const folded = { ...out, camp: { ...out.camp, panelsFolded: true } };
    for (let seconds = 7; seconds <= 14; seconds += 0.5) {
      viewer.render(seconds, folded);
    }
    const camera = passes.at(-2)?.camera as PerspectiveCamera;
    expect(camera.position.distanceTo(new Vector3(-3, 11, 4))).toBeLessThan(1);
    expect(texts).toContain("CAMP : 3 MACHINES DEHORS SUR 4");
    for (let seconds = 14.5; seconds <= 30; seconds += 0.5) {
      viewer.render(seconds, folded);
    }
    expect(Math.hypot(camera.position.x, camera.position.z)).toBeCloseTo(36, 0);
  });
});
