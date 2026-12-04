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
import { applyCommand } from "./game/commands";
import { type MissionState, startMission } from "./game/state";
import { flySurvey } from "./game/survey";
import { MAST_EYE } from "./scene/drone";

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
  const image = (width: number, height: number) => ({ data: new Uint8ClampedArray(width * height * 4) });
  const pens: Record<string, unknown> = { fillText: write, createImageData: image };
  const pen = new Proxy({}, { get: (_, name: string) => pens[name] ?? (() => undefined) });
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
  // The first viewer shapes the ground of the territory and draws the relief of the map, once for all the others.
  it("films the camp with the drone, then draws the cockpit, then the holograms on top", { timeout: 20_000 }, () => {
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
    viewer.render(0, { ...mission, modes: { ...mission.modes, economy: true } });
    const economy = passes[1].scene.getObjectByName("Control_economy") as Object3D;
    expect(economy.children[2].rotation.x).toBeCloseTo(-0.6);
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

  it("takes the keys of the map in full view: the scale, the site picked, the mule sent there", () => {
    const { viewer, orders } = setup();
    const found = { ...mission, exploration: { ...mission.exploration, found: [{ site: "arch" as const, day: 1, minute: 300 }] } };
    viewer.focusOn("Screen_Map");
    viewer.render(0, found);
    expect(viewer.type("t", "KeyT")).toBe(true);
    expect(viewer.type("Enter", "Enter")).toBe(true);
    expect(orders.at(-1)).toEqual({ type: "expedition", site: "arch" });
    expect(viewer.type("w", "KeyW")).toBe(false);
    viewer.render(1, found);
  });

  it("zooms the map with the wheel and moves the map of the camp with the mouse, on the map only", () => {
    const texts: string[] = [];
    const viewer = createViewer(wall(), fakeRenderer().renderer, () => fakeCanvas(texts), () => undefined, () => undefined);
    viewer.resize(1600, 900);
    const titles = () => texts.filter((words) => words === "CARTE DU RAID").length;
    viewer.render(0, mission);
    expect(viewer.zoom(-100)).toBe(false);
    viewer.focusOn("Screen_Map");
    viewer.render(1, mission);
    expect(viewer.zoom(0)).toBe(false);
    expect(viewer.zoom(-100)).toBe(true);
    viewer.render(2, mission);
    expect(titles()).toBe(1);
    viewer.look(-300, 40);
    viewer.render(3, mission);
    expect(titles()).toBe(2);
    expect(viewer.zoom(100)).toBe(true);
    viewer.render(4, mission);
    expect(texts).toContain("CARTE DU TERRITOIRE");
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
    const { viewer: hushed, texts: quiet } = setupMinitel();
    hushed.say(["JE SUIS MIRA."]);
    hushed.hush();
    hushed.render(10, mission);
    expect(quiet).not.toContain("MIRA> JE SUIS MIRA.");
  });

  it("has MIRA tell of a site the drone just discovered", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5, mission);
    const found = { ...mission, exploration: { ...mission.exploration, found: [{ site: "arch" as const, day: 1, minute: 300 }] } };
    viewer.render(6, found);
    viewer.render(20, found);
    expect(texts).toContain("MIRA> DECOUVERTE : ARCHE DE PIERRE.");
  });

  it("keeps what she found for after the question waiting, and writes an alert alone in its place", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5, mission);
    const found = { ...mission, exploration: { ...mission.exploration, found: [{ site: "arch" as const, day: 1, minute: 300 }] } };
    viewer.say(["JE PROPOSE : RAPPELER LA MULE."], "question");
    viewer.render(6, found, true);
    viewer.render(20, found, true);
    expect(texts).not.toContain("MIRA> DECOUVERTE : ARCHE DE PIERRE.");
    expect(texts).toContain("MIRA> JE PROPOSE : RAPPELER LA MULE.");
    viewer.render(21, found);
    viewer.render(40, found);
    expect(texts).toContain("MIRA> DECOUVERTE : ARCHE DE PIERRE.");
    viewer.alert(["!! TEMPETE DE SABLE"]);
    viewer.render(40.1, found);
    expect(texts.at(-1)).toBe("ALERTE");
    viewer.render(50, found);
    expect(texts.slice(-3)).toEqual(["MIRA> !! TEMPETE DE SABLE", expect.stringMatching(/^> _?$/), expect.any(String)]);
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
    const climate = pointOf(passes, "Control_generator");
    viewer.click(climate.x, climate.y);
    expect(orders).toEqual([{ type: "generator", on: true }]);
    expect(viewer.render(5, mission).focused).toBeNull();
  });

  it("sends the order for the mission as last drawn", () => {
    const { viewer, passes, orders } = setupDesk();
    viewer.render(1, { ...mission, camp: { ...mission.camp, generatorOn: true } });
    const climate = pointOf(passes, "Control_generator");
    viewer.click(climate.x, climate.y);
    expect(orders).toEqual([{ type: "generator", on: false }]);
  });

  it("tells what a click on the control under the reticle would do", () => {
    const { viewer, passes } = setup(desk());
    viewer.render(0, mission);
    const control = passes[1].scene.getObjectByName("Control_generator") as Object3D;
    const to = control.getWorldPosition(new Vector3()).sub(new Vector3(0, 1.25, 0));
    const yaw = Math.atan2(-to.x, -to.z);
    const pitch = Math.atan2(to.y, Math.hypot(to.x, to.z)) - 0.1;
    viewer.look(-yaw / 0.0022, -pitch / 0.0022);
    expect(viewer.render(1, mission).aim).toBe("Groupe électrogène : démarrer");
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
    const climate = pointOf(drawn.passes, "Control_generator");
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

describe("the cameras of the drone screen", () => {
  function setupDrone() {
    const texts: string[] = [];
    const canvas = () => fakeCanvas(texts);
    const fake = fakeRenderer();
    const orders: Command[] = [];
    const viewer = createViewer(wall(), fake.renderer, canvas, (command) => orders.push(command), () => undefined);
    viewer.resize(1600, 900);
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    const feedCamera = () => fake.passes.filter((pass) => pass.target === "target 768x576").at(-1)?.camera as PerspectiveCamera;
    const staticOf = () => {
      const room = fake.passes[1].scene;
      return ((room.getObjectByName("Screen_Drone") as Mesh).material as ShaderMaterial).uniforms.uStatic.value;
    };
    const title = () => texts.filter((text) => text.startsWith("CAMERA")).at(-1);
    return { viewer, texts, orders, feedCamera, staticOf, title };
  }

  const docked = (state: MissionState, id: "drone1" | "drone2", deployed: boolean): MissionState => ({
    ...state,
    machines: { ...state.machines, [id]: { ...state.machines[id], deployed } },
  });

  it("shows the camera of drone 1 at first, as it flies the survey, and the keys that work", () => {
    const { texts, feedCamera } = setupDrone();
    expect(texts).toContain("CAMERA DRONE 1 · PHOTOS DU CANYON 0 / 3");
    expect(texts).toContain("1 MAT  [2 DRONE 1]  3 DRONE 2 · V JOUR");
    expect(texts).toContain("P PHOTO · C AUTO · G ALLER · F SUIVRE · X STOP · ESPACE/MAJ : HAUT/BAS");
    expect(texts).toContain("TU PILOTES · SOURIS : CAP · ZQSD : AVANCER · P : PHOTO");
    expect(texts).toContain("BATT 100 %");
    expect(feedCamera().near).toBeLessThan(0.5);
  });

  it("is carried by the drone, under its body", () => {
    const { viewer, feedCamera } = setupDrone();
    for (let seconds = 5.5; seconds <= 12; seconds += 0.5) {
      viewer.render(seconds, mission);
    }
    const drone = new Vector3(14, 12, 5);
    expect(feedCamera().position.distanceTo(drone)).toBeLessThan(1.5);
  });

  it("cuts to the mast camera on 1, through a burst of static, and back to the drone on 2", () => {
    const { viewer, texts, feedCamera, staticOf } = setupDrone();
    expect(viewer.type("&", "Digit1")).toBe(true);
    viewer.render(5, mission);
    expect(staticOf()).toBe(1);
    expect(feedCamera().position.toArray()).toEqual([...MAST_EYE]);
    expect(texts).toContain("CAMERA DU MAT · CAMP");
    expect(texts).toContain("[1 MAT]  2 DRONE 1  3 DRONE 2 · V JOUR");
    expect(texts).toContain("ALIM CAMP");
    viewer.render(6, mission);
    expect(staticOf()).toBe(0);
    expect(viewer.type("1", "Digit1")).toBe(true);
    viewer.render(7, mission);
    expect(staticOf()).toBe(0);
    expect(viewer.type("2", "Digit2")).toBe(true);
    viewer.render(7, mission);
    expect(feedCamera().position.distanceTo(new Vector3(...MAST_EYE))).toBeGreaterThan(5);
    expect(viewer.type("4", "Digit4")).toBe(false);
  });

  it("cycles the vision mode of the feed on V, for every camera", () => {
    const { viewer, texts } = setupDrone();
    const room = () => {
      viewer.render(6, mission);
      return texts;
    };
    expect(viewer.type("v", "KeyV")).toBe(true);
    expect(room()).toContain("MODE NUIT");
    viewer.type("1", "Digit1");
    viewer.type("v", "KeyV");
    expect(room()).toContain("[1 MAT]  2 DRONE 1  3 DRONE 2 · V INFRAROUGE");
    viewer.type("v", "KeyV");
    expect(room().at(-5)).toBe("MODE JOUR");
  });

  it("shows a docked drone from the ground, and says so", () => {
    const { viewer, texts, feedCamera } = setupDrone();
    viewer.type("3", "Digit3");
    viewer.render(6, mission);
    expect(texts).toContain("CAMERA DRONE 2 · AU SOL, EN ATTENTE");
    expect(texts).toContain("1 MAT  2 DRONE 1  [3 DRONE 2] · V JOUR");
    expect(feedCamera().position.y).toBeLessThan(0.5);
  });

  it("switches by itself, once, to the camera of a drone that takes over the survey", () => {
    const { viewer, title } = setupDrone();
    viewer.type("1", "Digit1");
    viewer.render(6, mission);
    const second = docked(docked(mission, "drone2", true), "drone1", false);
    viewer.render(7, second);
    expect(title()).toBe("CAMERA DRONE 2 · PHOTOS DU CANYON 0 / 3");
    viewer.type("1", "Digit1");
    viewer.render(8, second);
    viewer.render(9, second);
    expect(title()).toMatch(/^CAMERA DU MAT/);
  });

  it("follows a machine sent out with the mast camera, turning at a limited rate, then sweeps the camp again", () => {
    const { viewer, feedCamera, title } = setupDrone();
    viewer.type("1", "Digit1");
    viewer.render(6, mission);
    const out = { ...mission, machines: { ...mission.machines, mule: { ...mission.machines.mule, deployed: true } } };
    let look = feedCamera().getWorldDirection(new Vector3());
    for (let seconds = 6.1; seconds <= 14; seconds += 0.1) {
      viewer.render(seconds, out);
      const next = feedCamera().getWorldDirection(new Vector3());
      expect(next.angleTo(look)).toBeLessThan(0.06);
      look = next;
    }
    viewer.render(14.05, out);
    expect(title()).toBe("CAMERA DU MAT · MULE QRX16");
    viewer.render(20, out);
    expect(title()).toBe("CAMERA DU MAT · CAMP");
  });

  it("turns the mast camera towards a spot of the camp that just changed, and names it", () => {
    const { viewer, feedCamera, title } = setupDrone();
    viewer.type("1", "Digit1");
    viewer.render(6, mission);
    const folded = { ...mission, camp: { ...mission.camp, panelsFolded: true } };
    for (let seconds = 6.1; seconds <= 13; seconds += 0.1) {
      viewer.render(seconds, folded);
    }
    expect(title()).toBe("CAMERA DU MAT · PANNEAUX SOLAIRES");
    const panels = new Vector3(-10, 1, -7).sub(new Vector3(...MAST_EYE)).normalize();
    expect(feedCamera().getWorldDirection(new Vector3()).angleTo(panels)).toBeLessThan(0.01);
  });
});
describe("steering the survey drone from its camera", () => {
  function setupSteer() {
    const fake = setup();
    fake.viewer.render(0, mission);
    fake.viewer.click(0, 0);
    fake.viewer.render(5, mission);
    return fake;
  }

  it("sets the stick from the held keys, by their place on the keyboard, and sends it only when it changes", () => {
    const { viewer, orders } = setupSteer();
    expect(viewer.type("z", "KeyW")).toBe(true);
    expect(viewer.type("z", "KeyW")).toBe(true);
    expect(viewer.type("q", "KeyA")).toBe(true);
    viewer.release("KeyW");
    viewer.release("KeyA");
    expect(orders).toEqual([
      { type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 },
      { type: "steer", thrust: 1, strafe: -1, climb: 0, yaw: 0 },
      { type: "steer", thrust: 0, strafe: -1, climb: 0, yaw: 0 },
      { type: "steer", thrust: 0, strafe: 0, climb: 0, yaw: 0 },
    ]);
  });

  it("takes a photo on P while it steers the survey drone, and none on another camera", () => {
    const { viewer, orders } = setupSteer();
    expect(viewer.type("p", "KeyP")).toBe(true);
    expect(orders).toEqual([{ type: "photo" }]);
    viewer.type("1", "Digit1");
    expect(viewer.type("p", "KeyP")).toBe(false);
    expect(orders).toEqual([{ type: "photo" }]);
  });

  it("puts the stick back to neutral on leaving the screen", () => {
    const { viewer, orders } = setupSteer();
    viewer.type("ArrowRight", "ArrowRight");
    viewer.leave();
    expect(orders.at(-1)).toEqual({ type: "steer", thrust: 0, strafe: 0, climb: 0, yaw: 0 });
    expect(viewer.type("ArrowUp", "ArrowUp")).toBe(false);
    viewer.release("ArrowRight");
    expect(orders).toHaveLength(2);
  });

  it("puts the stick back to neutral on switching camera, and takes no stick key on another camera", () => {
    const { viewer, orders } = setupSteer();
    viewer.type("s", "KeyS");
    viewer.type("1", "Digit1");
    expect(orders.at(-1)).toEqual({ type: "steer", thrust: 0, strafe: 0, climb: 0, yaw: 0 });
    expect(viewer.type("s", "KeyS")).toBe(false);
    expect(orders).toHaveLength(2);
  });

  it("puts the stick back to neutral once the drone no longer flies the survey", () => {
    const { viewer, orders } = setupSteer();
    viewer.type("d", "KeyD");
    viewer.render(6, { ...mission, machines: { ...mission.machines, drone1: { ...mission.machines.drone1, deployed: false } } });
    expect(orders.at(-1)).toEqual({ type: "steer", thrust: 0, strafe: 0, climb: 0, yaw: 0 });
  });

  it("turns the drone with the mouse across, in one order per frame at most, and never the head", () => {
    const { viewer, orders, passes } = setupSteer();
    const eye = () => (passes.filter((pass) => pass.target === "screen").at(-1)?.camera as PerspectiveCamera).quaternion.clone();
    const before = eye();
    viewer.look(40, 0);
    viewer.look(60, 0);
    expect(orders).toEqual([]);
    viewer.render(5.1, mission);
    expect(orders).toHaveLength(1);
    expect(orders[0]).toMatchObject({ type: "steer", thrust: 0, strafe: 0, climb: 0 });
    expect((orders[0] as { yaw: number }).yaw).toBeCloseTo(0.25);
    viewer.render(5.2, mission);
    expect(orders).toHaveLength(1);
    expect(eye().equals(before)).toBe(true);
  });

  it("sends the turn with the stick as held", () => {
    const { viewer, orders } = setupSteer();
    viewer.type("z", "KeyW");
    viewer.look(-10, 0);
    viewer.render(5.1, mission);
    expect(orders.at(-1)).toMatchObject({ type: "steer", thrust: 1, strafe: 0, climb: 0 });
    expect((orders.at(-1) as { yaw: number }).yaw).toBeCloseTo(-0.025);
  });

  it("leaves the drone to its autopilot for a slight move of the mouse, and takes it back for a deliberate one", () => {
    const { viewer, orders } = setupSteer();
    const flown = { ...mission, survey: { ...mission.survey, autopilot: { mode: "mira" as const } } };
    viewer.look(4, 0);
    viewer.render(5.1, flown);
    expect(orders).toEqual([]);
    viewer.look(-12, 0);
    viewer.render(5.2, flown);
    expect(orders).toHaveLength(1);
  });

  it("tilts the camera of the drone with the mouse up and down, from straight ahead to straight down", () => {
    const { viewer, orders, passes } = setupSteer();
    const feedLook = () => {
      for (let seconds = 5.25; seconds <= 9; seconds += 0.25) {
        viewer.render(seconds, mission);
      }
      const camera = passes.filter((pass) => pass.target === "target 768x576").at(-1)?.camera as PerspectiveCamera;
      return camera.getWorldDirection(new Vector3());
    };
    viewer.look(0, 100000);
    expect(feedLook().y).toBeCloseTo(-1);
    viewer.look(0, -100000);
    expect(feedLook().y).toBeCloseTo(0);
    expect(orders).toEqual([]);
  });

  it("takes no mouse movement on another camera, nor on another monitor", () => {
    const { viewer, orders } = setupSteer();
    viewer.type("1", "Digit1");
    viewer.look(100, 0);
    viewer.render(6, mission);
    expect(orders).toEqual([]);
  });

  it("tells where it sees a machine, its heading as the survey counts it", () => {
    const { viewer } = setupSteer();
    const pad = viewer.sight("drone2");
    expect(pad).toMatchObject({ x: 16.6, z: 8.8 });
    expect(pad?.heading).toBeCloseTo(Math.PI / 2);
  });
});

describe("the autopilot from the drone screen", () => {
  function setupPilot() {
    const texts: string[] = [];
    const fake = fakeRenderer();
    const orders: Command[] = [];
    const viewer = createViewer(wall(), fake.renderer, () => fakeCanvas(texts), (command) => orders.push(command), () => undefined);
    viewer.resize(1600, 900);
    viewer.render(0, mission);
    viewer.click(0, 0);
    viewer.render(5, mission);
    return { viewer, texts, orders };
  }

  it("opens the list of the zones on G, flies to the one picked by its digit instead of switching camera", () => {
    const { viewer, texts, orders } = setupPilot();
    expect(viewer.type("g", "KeyG")).toBe(true);
    viewer.render(5.1, mission);
    expect(texts).toEqual(expect.arrayContaining(["ALLER A :", "1 DUNE 7", "CHIFFRE : CHOISIR · ECHAP : FERMER"]));
    expect(viewer.type("&", "Digit1")).toBe(true);
    expect(orders).toEqual([{ type: "autopilot", autopilot: { mode: "goto", zone: "dune7" } }]);
    expect(viewer.type("&", "Digit1")).toBe(true);
    viewer.render(5.2, mission);
    expect(texts.filter((text) => text.startsWith("CAMERA")).at(-1)).toBe("CAMERA DU MAT · CAMP");
  });

  it("hands the stick to the autopilot without a release of a held key taking it back", () => {
    const { viewer, orders } = setupPilot();
    viewer.type("z", "KeyW");
    viewer.type("c", "KeyC");
    viewer.release("KeyW");
    expect(orders).toEqual([
      { type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 },
      { type: "autopilot", autopilot: { mode: "map" } },
    ]);
    viewer.type("x", "KeyX");
    expect(orders.at(-1)).toEqual({ type: "autopilot", autopilot: null });
  });

  it("lists the machines out on F, and closes a list on Escape or on its letter", () => {
    const { viewer, texts, orders } = setupPilot();
    viewer.type("f", "KeyF");
    viewer.render(5.1, mission);
    expect(texts).toEqual(expect.arrayContaining(["SUIVRE :", "1 CH2019"]));
    expect(viewer.type("Escape", "Escape")).toBe(true);
    expect(viewer.type("Escape", "Escape")).toBe(false);
    viewer.type("f", "KeyF");
    viewer.type("f", "KeyF");
    viewer.type("1", "Digit1");
    expect(orders).toEqual([]);
  });

  it("closes its list on leaving the screen, and takes no key of the autopilot on another camera", () => {
    const { viewer, orders } = setupPilot();
    viewer.type("g", "KeyG");
    viewer.leave();
    viewer.render(5.1, mission);
    viewer.click(0, 0);
    viewer.render(10, mission);
    viewer.type("1", "Digit1");
    expect(orders).toEqual([]);
    expect(viewer.type("g", "KeyG")).toBe(false);
    expect(viewer.type("c", "KeyC")).toBe(false);
  });

  it("points at the next view of the canyon with its distance on the camera of the survey drone, and draws the radar", () => {
    const { viewer, texts } = setupPilot();
    viewer.render(5.1, mission);
    expect(texts.some((text) => /^PHOTO BELVEDERE · \d+ M$/.test(text))).toBe(true);
    expect(texts).toEqual(expect.arrayContaining(["N", "50 M", "CH2019"]));
    const going = applyCommand(flySurvey(mission, 0.01), { type: "autopilot", autopilot: { mode: "goto", zone: "camp" } });
    viewer.render(5.2, going);
    expect(texts.some((text) => text.startsWith("CAMP · "))).toBe(true);
  });

  it("draws neither pointer nor radar on the mast camera, and only the radar on the other drone", () => {
    const { viewer, texts } = setupPilot();
    viewer.type("1", "Digit1");
    texts.length = 0;
    viewer.render(5.1, mission);
    expect(texts).not.toContain("50 M");
    viewer.type("3", "Digit3");
    viewer.render(5.2, mission);
    expect(texts).toContain("50 M");
    expect(texts.some((text) => text.startsWith("PHOTO BELVEDERE · "))).toBe(false);
  });
});

