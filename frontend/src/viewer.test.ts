import { type Camera, type Mesh, type PerspectiveCamera, type Scene, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { SCREEN_NAMES } from "./scene/screens";
import { fakeModels } from "./scene/testModels";
import { LOOK_LIMITS } from "./view/look";
import { createViewer, type Renderer } from "./viewer";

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

function fakeCanvas(): HTMLCanvasElement {
  const pen = { fillRect: () => undefined, fillText: () => undefined };
  return { getContext: () => pen } as unknown as HTMLCanvasElement;
}

/** Fake models, with the drone monitor in front of the seat and the minitel off to the right. */
function wall() {
  const models = fakeModels();
  models.get("cockpit")?.getObjectByName("Mount_Drone")?.position.set(0, 1.25, -3);
  models.get("cockpit")?.getObjectByName("Mount_Minitel")?.position.set(2, 1.25, -3);
  return models;
}

function setup() {
  const fake = fakeRenderer();
  const viewer = createViewer(wall(), fake.renderer, fakeCanvas);
  viewer.resize(1600, 900);
  return { ...fake, viewer };
}

describe("createViewer", () => {
  it("films the camp with the drone, then draws the cockpit, then the holograms on top", () => {
    const { viewer, passes, log } = setup();
    viewer.render(1);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "screen", "screen"]);
    expect(passes[1].viewport).toBe("0,0,1600,900");
    expect(passes[2].viewport).toBe("24,760,348,116");
    expect(passes.map((pass) => pass.autoClear)).toEqual([true, true, false]);
    expect(log).toContain("clearDepth");
  });

  it("leaves the renderer ready for the next frame", () => {
    const { viewer, renderer, passes } = setup();
    viewer.render(1);
    viewer.render(2);
    expect(renderer.autoClear).toBe(true);
    expect(passes).toHaveLength(6);
  });

  it("puts a live picture on every monitor of the cockpit", () => {
    const { viewer, passes } = setup();
    viewer.render(3);
    const room = passes[1].scene;
    for (const name of SCREEN_NAMES) {
      const glass = room.getObjectByName(name) as Mesh;
      expect((glass.material as ShaderMaterial).uniforms.uTime.value).toBe(3);
    }
  });

  it("shows the drone feed on the drone TV only", () => {
    const { viewer, passes } = setup();
    viewer.render(0);
    const room = passes[1].scene;
    const picture = (name: string) => ((room.getObjectByName(name) as Mesh).material as ShaderMaterial).uniforms.uMap.value;
    expect(picture("Screen_Drone").isRenderTargetTexture).toBe(true);
    expect(picture("Screen_Minitel").isCanvasTexture).toBe(true);
  });

  it("sits the player at the seat, facing the monitor wall", () => {
    const { viewer, passes } = setup();
    viewer.render(0);
    const eye = passes[1].camera as PerspectiveCamera;
    expect(eye.position.toArray()).toEqual([0, 1.25, 0]);
    expect(eye.rotation.y).toBe(0);
    expect(eye.aspect).toBeCloseTo(1600 / 900);
  });

  it("turns the head without ever moving the seat", () => {
    const { viewer, passes } = setup();
    viewer.look(-200, 0);
    viewer.look(-100000, 100000);
    viewer.render(0);
    const eye = passes[1].camera as PerspectiveCamera;
    expect(eye.rotation.y).toBe(LOOK_LIMITS.yaw);
    expect(eye.rotation.x).toBeCloseTo(0.1 - LOOK_LIMITS.pitch);
    expect(eye.position.toArray()).toEqual([0, 1.25, 0]);
  });

  it("resizes the picture with the window", () => {
    const { viewer, log, passes } = setup();
    viewer.resize(800, 800);
    viewer.render(0);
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
    expect(viewer.render(0).aimed).toBe("Screen_Drone");
    viewer.look(0, -100000);
    expect(viewer.render(1).aimed).toBeNull();
  });

  it("opens the clicked monitor behind a burst of glitch", () => {
    const { viewer, passes } = setup();
    viewer.render(10);
    viewer.click(0, 0);
    expect(viewer.render(10.06)).toMatchObject({ focused: null, aimed: null });
    expect(viewer.render(10.06).glitch).toBeCloseTo(0.5);
    expect(viewer.render(10.13)).toMatchObject({ focused: "Screen_Drone", aimed: null });
    expect(viewer.render(10.13).glitch).toBeGreaterThan(0.95);
    expect(viewer.render(12)).toEqual({ glitch: 0, focused: "Screen_Drone", aimed: null });
    passes.length = 0;
    viewer.render(12);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "screen"]);
  });

  it("draws the cockpit off screen and tears it apart while the view changes", () => {
    const { viewer, passes } = setup();
    viewer.render(10);
    viewer.click(0, 0);
    passes.length = 0;
    viewer.render(10.06);
    expect(passes.map((pass) => pass.target)).toEqual(["target 768x576", "target 1600x900", "screen"]);
    const tear = passes[2].scene.children[0] as Mesh;
    const { uAmount, uPicture, uTime } = (tear.material as ShaderMaterial).uniforms;
    expect(uAmount.value).toBeCloseTo(0.5);
    expect(uTime.value).toBe(10.06);
    expect(uPicture.value.isRenderTargetTexture).toBe(true);
  });

  it("drops the holograms while the picture is broken", () => {
    const { viewer, passes } = setup();
    viewer.render(10);
    viewer.click(-0.9, -0.9);
    viewer.click(0, 0);
    passes.length = 0;
    viewer.render(10.2);
    expect(passes.every((pass) => pass.autoClear)).toBe(true);
  });

  it("fills the view with the monitor, seen straight on", () => {
    const { viewer, passes } = setup();
    viewer.render(0);
    viewer.click(0, 0);
    viewer.render(5);
    const eye = eyeOf(passes);
    expect(eye.position.x).toBeCloseTo(0);
    expect(eye.position.y).toBeCloseTo(1.25);
    expect(eye.position.z).toBeCloseTo(-2.5 + 1 / Math.tan((58 * Math.PI) / 360));
    expect(eye.rotation.x).toBeCloseTo(0);
  });

  it("opens the monitor under the pointer when the click is off centre", () => {
    const { viewer } = setup();
    viewer.render(0);
    viewer.click(0.92, 0);
    expect(viewer.render(5).focused).toBe("Screen_Minitel");
  });

  it("does nothing when the click misses every monitor", () => {
    const { viewer } = setup();
    viewer.render(0);
    viewer.click(-0.9, -0.9);
    expect(viewer.render(5)).toEqual({ glitch: 0, focused: null, aimed: "Screen_Drone" });
  });

  it("keeps the head still while a monitor fills the view", () => {
    const { viewer, passes } = setup();
    viewer.render(0);
    viewer.click(0, 0);
    viewer.look(-500, 0);
    viewer.render(5);
    viewer.leave();
    viewer.render(10);
    expect(eyeOf(passes).rotation.y).toBe(0);
  });

  it("goes back to the seat on the next click, through the glitch again", () => {
    const { viewer, passes } = setup();
    viewer.render(0);
    viewer.click(0, 0);
    viewer.render(5);
    viewer.click(0, 0);
    expect(viewer.render(5.05).focused).toBe("Screen_Drone");
    expect(viewer.render(7)).toEqual({ glitch: 0, focused: null, aimed: "Screen_Drone" });
    expect(eyeOf(passes).position.toArray()).toEqual([0, 1.25, 0]);
    expect(passes.slice(-3).map((pass) => pass.autoClear)).toEqual([true, true, false]);
  });

  it("goes back to the seat when asked to leave", () => {
    const { viewer } = setup();
    viewer.render(0);
    viewer.click(0, 0);
    viewer.render(5);
    viewer.leave();
    expect(viewer.render(7).focused).toBeNull();
  });

  it("takes no key while seated or on another monitor than the Minitel", () => {
    const { viewer } = setup();
    viewer.render(0);
    expect(viewer.type("a", 300)).toBe(false);
    viewer.click(0, 0);
    viewer.render(5);
    expect(viewer.type("a", 300)).toBe(false);
  });

  it("ignores clicks while the picture is broken", () => {
    const { viewer } = setup();
    viewer.render(0);
    viewer.click(0, 0);
    viewer.render(0.2);
    viewer.click(0, 0);
    expect(viewer.render(5).focused).toBe("Screen_Drone");
  });
});

describe("typing on the Minitel", () => {
  function setupMinitel() {
    const texts: string[] = [];
    const pen = { fillRect: () => undefined, fillText: (text: string) => texts.push(text) };
    const canvas = () => ({ getContext: () => pen }) as unknown as HTMLCanvasElement;
    const viewer = createViewer(wall(), fakeRenderer().renderer, canvas);
    viewer.resize(1600, 900);
    viewer.render(0);
    viewer.click(0.92, 0);
    return { viewer, texts };
  }

  it("waits for the Minitel to fill the view", () => {
    const { viewer } = setupMinitel();
    viewer.render(0.1);
    expect(viewer.type("a", 300)).toBe(false);
  });

  it("writes the typed keys on its tube, and leaves the other keys alone", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5);
    expect(viewer.type("a", 300)).toBe(true);
    expect(viewer.type(" ", 300)).toBe(true);
    expect(viewer.type("Tab", 300)).toBe(false);
    viewer.render(5);
    expect(texts.at(-2)).toBe("> A _");
  });

  it("keeps talking while the player is elsewhere", () => {
    const { viewer, texts } = setupMinitel();
    viewer.render(5);
    viewer.leave();
    viewer.render(50);
    viewer.render(52);
    expect(texts.join(" ")).toContain("TOUJOURS LA ?");
    expect(viewer.type("a", 300)).toBe(false);
  });
});
