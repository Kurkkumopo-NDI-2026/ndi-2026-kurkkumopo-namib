import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MODEL_NAMES } from "./scene/assets";

type Listener = (event: { movementX: number; movementY: number; pointerType: string }) => void;

const viewer = { render: vi.fn(), look: vi.fn(), resize: vi.fn() };
const createViewer = vi.fn((..._args: unknown[]) => viewer);
const loadAsync = vi.fn(async (url: string) => ({ scene: { url } }));
const setPixelRatio = vi.fn();
const shadowMap = { enabled: false };

vi.mock("./viewer", () => ({ createViewer }));
vi.mock("three", () => ({
  WebGLRenderer: class {
    setPixelRatio = setPixelRatio;
    shadowMap = shadowMap;
  },
}));
vi.mock("three/examples/jsm/loaders/GLTFLoader.js", () => ({
  GLTFLoader: class {
    loadAsync = loadAsync;
  },
}));

function fakePage() {
  const listeners = new Map<string, Listener>();
  const listen = (type: string, listener: Listener) => listeners.set(type, listener);
  const canvas = { addEventListener: listen, requestPointerLock: vi.fn() };
  const readouts = new Map<string, { textContent: string }>();
  const toggle = vi.fn();
  const frames: ((milliseconds: number) => void)[] = [];
  const page = {
    pointerLockElement: null as unknown,
    body: { classList: { toggle } },
    addEventListener: listen,
    createElement: vi.fn((tag: string) => ({ tag })),
    querySelector: (selector: string) => {
      if (selector === "#view") {
        return canvas;
      }
      const readout = readouts.get(selector) ?? { textContent: "" };
      readouts.set(selector, readout);
      return readout;
    },
  };
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { devicePixelRatio: 3, innerWidth: 1280, innerHeight: 720, addEventListener: listen });
  vi.stubGlobal("requestAnimationFrame", (frame: (milliseconds: number) => void) => frames.push(frame));
  const fire = (type: string, movementX = 0, movementY = 0, pointerType = "mouse") =>
    listeners.get(type)?.({ movementX, movementY, pointerType });
  return { page, canvas, readouts, toggle, frames, fire };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
});

afterEach(() => {
  vi.unstubAllGlobals();
});

it("loads every model and hands them to the viewer", async () => {
  const { canvas, page } = fakePage();
  await import("./main");

  expect(loadAsync).toHaveBeenCalledTimes(MODEL_NAMES.length);
  expect(loadAsync).toHaveBeenCalledWith("/models/cockpit.glb");
  const [models, , makeCanvas] = createViewer.mock.calls[0] as [Map<string, unknown>, unknown, () => unknown];
  expect([...models.keys()]).toEqual([...MODEL_NAMES]);
  expect(models.get("drone")).toEqual({ url: "/models/drone.glb" });
  expect(makeCanvas()).toEqual({ tag: "canvas" });
  expect(page.createElement).toHaveBeenCalledWith("canvas");
  expect(canvas.requestPointerLock).not.toHaveBeenCalled();
});

it("caps the pixel ratio and fits the view to the window", async () => {
  const { fire } = fakePage();
  await import("./main");

  expect(setPixelRatio).toHaveBeenCalledWith(2);
  expect(shadowMap.enabled).toBe(true);
  expect(viewer.resize).toHaveBeenCalledWith(1280, 720);
  fire("resize");
  expect(viewer.resize).toHaveBeenCalledTimes(2);
});

it("takes the pointer on click, so that no cursor is shown", async () => {
  const { canvas, page, toggle, fire } = fakePage();
  await import("./main");

  fire("click");
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  page.pointerLockElement = canvas;
  fire("pointerlockchange");
  expect(toggle).toHaveBeenLastCalledWith("looking", true);
  page.pointerLockElement = null;
  fire("pointerlockchange");
  expect(toggle).toHaveBeenLastCalledWith("looking", false);
});

it("turns the head only while the pointer is taken, or by touch", async () => {
  const { canvas, page, fire } = fakePage();
  await import("./main");

  fire("pointermove", 10, 5);
  expect(viewer.look).not.toHaveBeenCalled();
  page.pointerLockElement = canvas;
  fire("pointermove", 10, 5);
  expect(viewer.look).toHaveBeenLastCalledWith(10, 5);
  page.pointerLockElement = null;
  fire("pointermove", -3, 2, "touch");
  expect(viewer.look).toHaveBeenLastCalledWith(-3, 2);
});

it("draws every frame and keeps the visor readouts up to date", async () => {
  const { frames, readouts } = fakePage();
  await import("./main");

  expect(frames).toHaveLength(1);
  frames[0](60000);
  expect(viewer.render).toHaveBeenCalledWith(60);
  expect(readouts.get('[data-hud="clock"]')?.textContent).toBe("05:30");
  expect(readouts.get('[data-hud="air"]')?.textContent).toMatch(/^\d+ °C$/);
  expect(frames).toHaveLength(2);
});
