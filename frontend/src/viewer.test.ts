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
      target = renderTarget ? `feed ${renderTarget.width}x${renderTarget.height}` : "screen";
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

function setup() {
  const fake = fakeRenderer();
  const viewer = createViewer(fakeModels(), fake.renderer, fakeCanvas);
  viewer.resize(1600, 900);
  return { ...fake, viewer };
}

describe("createViewer", () => {
  it("films the camp with the drone, then draws the cockpit, then the holograms on top", () => {
    const { viewer, passes, log } = setup();
    viewer.render(1);
    expect(passes.map((pass) => pass.target)).toEqual(["feed 1024x576", "screen", "screen"]);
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

  it("shows the drone feed on the main monitor only", () => {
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
