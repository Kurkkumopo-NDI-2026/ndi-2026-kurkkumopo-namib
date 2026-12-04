import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { MissionState } from "./game/state";
import { MODEL_NAMES } from "./scene/assets";
import { advance, miraLines, TUTORIAL_START } from "./view/tutorial";

interface FakeEvent {
  movementX: number;
  movementY: number;
  pointerType: string;
  clientX: number;
  clientY: number;
  code: string;
  key: string;
  ctrlKey: boolean;
  altKey: boolean;
  metaKey: boolean;
  preventDefault: () => void;
}
type Modifiers = Partial<Pick<FakeEvent, "ctrlKey" | "altKey" | "metaKey">>;
type Listener = (event: FakeEvent) => void;

const seatedFrame = { glitch: 0, focused: null as string | null, aim: "" };
const viewer = {
  render: vi.fn((_seconds: number, _mission: { day: number; minute: number }) => seatedFrame),
  look: vi.fn(),
  resize: vi.fn(),
  click: vi.fn(),
  leave: vi.fn(),
  type: vi.fn((_key: string) => false),
  focusOn: vi.fn(),
  say: vi.fn(),
};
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
  const readouts = new Map<string, { textContent: string; replaceChildren: (...items: unknown[]) => void }>();
  const setProperty = vi.fn();
  const toggle = vi.fn();
  const frames: ((milliseconds: number) => void)[] = [];
  const page = {
    pointerLockElement: null as unknown,
    body: { classList: { toggle }, style: { setProperty } },
    addEventListener: listen,
    createElement: vi.fn((tag: string) => ({ tag })),
    querySelector: (selector: string) => {
      if (selector === "#view") {
        return canvas;
      }
      const readout = readouts.get(selector) ?? { textContent: "", replaceChildren: vi.fn() };
      readouts.set(selector, readout);
      return readout;
    },
  };
  vi.stubGlobal("document", page);
  vi.stubGlobal("window", { devicePixelRatio: 3, innerWidth: 1280, innerHeight: 720, addEventListener: listen });
  vi.stubGlobal("requestAnimationFrame", (frame: (milliseconds: number) => void) => frames.push(frame));
  const preventDefault = vi.fn();
  const event = (movementX: number, movementY: number, pointerType: string, code: string, key: string): FakeEvent => ({
    movementX,
    movementY,
    pointerType,
    clientX: movementX,
    clientY: movementY,
    code,
    key,
    ctrlKey: false,
    altKey: false,
    metaKey: false,
    preventDefault,
  });
  const fire = (type: string, movementX = 0, movementY = 0, pointerType = "mouse") =>
    listeners.get(type)?.(event(movementX, movementY, pointerType, "", ""));
  const press = (code: string, key = "", modifiers: Modifiers = {}) =>
    listeners.get("keydown")?.({ ...event(0, 0, "", code, key), ...modifiers });
  /** Skips the tutorial the way a returning player does, so that the mission runs from the first frame. */
  const skipTutorial = () => press("F2", "F2");
  return { page, canvas, readouts, toggle, setProperty, frames, fire, press, preventDefault, skipTutorial };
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

it("carries out the orders given from the cockpit on the mission", async () => {
  const { frames } = fakePage();
  await import("./main");

  const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
  dispatch({ type: "standby", device: "lab", standby: true });
  frames[0](1000);
  const asleep = expect.objectContaining({ lab: expect.objectContaining({ standby: true }) });
  expect(viewer.render).toHaveBeenCalledWith(1, expect.objectContaining({ devices: asleep }));
});

it("counts the real seconds since the last order on each frame", async () => {
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  frames[0](40000);
  expect(shown().vigilance.idleSeconds).toBe(40);
  const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
  dispatch({ type: "generator", on: true });
  frames[1](45000);
  expect(shown().vigilance.idleSeconds).toBe(5);
});

it("flies the survey drone on each frame, as the stick was set", async () => {
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
  dispatch({ type: "steer", turn: 0, thrust: 1 });
  frames[0](2000);
  expect(shown().survey.drone).toBeNull();
  skipTutorial();
  frames[1](4000);
  expect(shown().survey).toMatchObject({ drone: "drone1", turn: 0, thrust: 1 });
  expect(Math.hypot(shown().survey.x - 14, shown().survey.z - 5)).toBeCloseTo(7);
});

it("takes a click or a key as a sign of activity, even without an order", async () => {
  const { frames, fire, press, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  frames[0](40000);
  fire("click");
  frames[1](42000);
  expect(shown().vigilance.idleSeconds).toBe(2);
  press("KeyM", "m");
  frames[2](45000);
  expect(shown().vigilance.idleSeconds).toBe(3);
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
  expect(viewer.leave).not.toHaveBeenCalled();
  page.pointerLockElement = null;
  fire("pointerlockchange");
  expect(toggle).toHaveBeenLastCalledWith("looking", false);
});

it("opens the monitor under the pointer on a click with the cursor", async () => {
  const { fire } = fakePage();
  await import("./main");

  fire("click", 960, 180);
  expect(viewer.click).toHaveBeenLastCalledWith(0.5, 0.5);
});

it("opens the monitor under the reticle once the pointer is taken", async () => {
  const { canvas, page, fire } = fakePage();
  await import("./main");

  page.pointerLockElement = canvas;
  fire("click", 960, 180);
  expect(viewer.click).toHaveBeenLastCalledWith(0, 0);
  expect(canvas.requestPointerLock).not.toHaveBeenCalled();
});

it("goes back to the seat when the pointer is released", async () => {
  const { page, fire } = fakePage();
  await import("./main");

  page.pointerLockElement = null;
  fire("pointerlockchange");
  expect(viewer.leave).toHaveBeenCalledOnce();
});

it("only takes the pointer back on the click after it was released, so as not to open a monitor", async () => {
  const { canvas, page, fire } = fakePage();
  await import("./main");

  page.pointerLockElement = canvas;
  fire("pointerlockchange");
  page.pointerLockElement = null;
  fire("pointerlockchange");
  expect(viewer.leave).toHaveBeenCalledOnce();
  fire("click", 960, 180);
  expect(viewer.click).not.toHaveBeenCalled();
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
});

it("catches a refused pointer, and asks again on the next click", async () => {
  const { canvas, fire } = fakePage();
  const refusal = Promise.reject(new DOMException("exited the lock", "SecurityError"));
  const caught = vi.spyOn(refusal, "catch");
  canvas.requestPointerLock.mockReturnValueOnce(refusal);
  await import("./main");

  fire("click");
  expect(caught).toHaveBeenCalledOnce();
  fire("click");
  expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
});

it("goes back to the seat on Space, a key the browser leaves to the page", async () => {
  const { press, preventDefault } = fakePage();
  await import("./main");

  press("Space");
  expect(viewer.leave).toHaveBeenCalledOnce();
  expect(preventDefault).toHaveBeenCalledOnce();
});

it("goes back to the seat on Escape when the browser lets the page see it", async () => {
  const { press } = fakePage();
  await import("./main");

  press("Escape");
  expect(viewer.leave).toHaveBeenCalledOnce();
});

it("goes back to the seat on Tab, the way back from the Minitel", async () => {
  const { press } = fakePage();
  await import("./main");

  press("Tab", "Tab");
  expect(viewer.type).toHaveBeenCalledWith("Tab");
  expect(viewer.leave).toHaveBeenCalledOnce();
});

it("types on the Minitel the keys it takes, Space included, without going back", async () => {
  const { press, preventDefault } = fakePage();
  await import("./main");

  viewer.type.mockReturnValueOnce(true);
  press("Space", " ");
  expect(viewer.type).toHaveBeenCalledWith(" ");
  expect(preventDefault).toHaveBeenCalledOnce();
  expect(viewer.leave).not.toHaveBeenCalled();
});

it("leaves the shortcuts of the browser alone, but types with AltGr", async () => {
  const { press } = fakePage();
  await import("./main");

  press("KeyR", "r", { ctrlKey: true });
  press("KeyC", "c", { metaKey: true });
  expect(viewer.type).not.toHaveBeenCalled();
  press("Digit0", "@", { ctrlKey: true, altKey: true });
  expect(viewer.type).toHaveBeenCalledWith("@");
});

it("ignores the other keys", async () => {
  const { press, preventDefault } = fakePage();
  await import("./main");

  press("KeyA");
  expect(viewer.leave).not.toHaveBeenCalled();
  expect(preventDefault).not.toHaveBeenCalled();
});

it("shows the glitch, the focused state and what is aimed at on each frame", async () => {
  const { frames, readouts, toggle, setProperty } = fakePage();
  await import("./main");

  viewer.render.mockReturnValueOnce({ glitch: 0.5, focused: null, aim: "Labo : mettre en veille" });
  frames[0](1000);
  expect(setProperty).toHaveBeenLastCalledWith("--glitch", "0.500");
  expect(toggle).toHaveBeenCalledWith("focused", false);
  expect(toggle).toHaveBeenLastCalledWith("typing", false);
  expect(readouts.get('[data-hud="aim"]')?.textContent).toBe("Labo : mettre en veille");

  viewer.render.mockReturnValueOnce({ glitch: 0, focused: "Screen_Minitel", aim: "" });
  frames[1](2000);
  expect(toggle).toHaveBeenCalledWith("focused", true);
  expect(toggle).toHaveBeenLastCalledWith("typing", true);
  expect(readouts.get('[data-hud="aim"]')?.textContent).toBe("");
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
  const { frames, readouts, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

  expect(frames).toHaveLength(1);
  frames[0](60000);
  expect(viewer.render).toHaveBeenCalledWith(60, expect.objectContaining({ day: 1, minute: 500 }));
  expect(readouts.get('[data-hud="day"]')?.textContent).toBe("Jour 1 / 4 · Désert du Namib");
  expect(readouts.get('[data-hud="clock"]')?.textContent).toBe("08:20");
  expect(readouts.get('[data-hud="air"]')?.textContent).toMatch(/^\d+ °C$/);
  expect(frames).toHaveLength(2);
});

it("runs the mission clock: a day of watch in four and a half minutes, then the next dawn", async () => {
  const { frames, readouts, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

  frames[0](135000);
  expect(readouts.get('[data-hud="clock"]')?.textContent).toBe("12:30");
  expect(viewer.render).toHaveBeenLastCalledWith(135, expect.objectContaining({ day: 1, minute: 750 }));

  frames[1](270000);
  expect(readouts.get('[data-hud="day"]')?.textContent).toBe("Jour 2 / 4 · Désert du Namib");
  expect(readouts.get('[data-hud="clock"]')?.textContent).toBe("05:00");
});

it("shows the end screen with the outcome and the score once the mission is over", async () => {
  const { frames, readouts, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

  frames[0](1000);
  expect(readouts.get("#ending")).toMatchObject({ hidden: true });
  expect(readouts.get('[data-ending="title"]')?.textContent).toBe("");
  for (let day = 1; day <= 4; day += 1) {
    frames[day](day * 270000);
  }
  expect(readouts.get("#ending")).toMatchObject({ hidden: false });
  expect(readouts.get('[data-ending="title"]')?.textContent).toBe("Mission accomplie");
  expect(readouts.get('[data-ending="score"]')?.textContent).toMatch(/^Score \d+$/);
});

it("stops the clock on the kit check of the first morning, and lets its countdown run out in real time", async () => {
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  frames[0](1000);
  frames[1](20000);
  expect(shown()).toMatchObject({ day: 1, crises: [{ kind: "kit", secondsLeft: 20 }] });
  const stopped = shown().minute;

  frames[2](30000);
  expect(shown()).toMatchObject({ minute: stopped, crises: [{ secondsLeft: 10 }] });

  frames[3](45000);
  expect(shown().crises).toEqual([]);
  expect(shown().kit).toMatchObject({ day: 1, fixed: false });
  expect(shown().minute).toBeGreaterThan(stopped);
});

describe("the tutorial", () => {
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
  const viewing = (focused: string | null) => viewer.render.mockReturnValueOnce({ ...seatedFrame, focused });

  it("opens on the Minitel, where MIRA starts talking", async () => {
    fakePage();
    await import("./main");

    expect(viewer.focusOn).toHaveBeenCalledWith("Screen_Minitel");
    expect(viewer.say).toHaveBeenCalledExactlyOnceWith(miraLines(TUTORIAL_START));
  });

  it("holds the mission clock, the countdowns and the idle time while it runs", async () => {
    const { frames } = fakePage();
    await import("./main");

    frames[0](60000);
    expect(shown()).toMatchObject({ day: 1, minute: 300, vigilance: { idleSeconds: 0 } });
  });

  it("is done by doing each step for real, then lets the mission run", async () => {
    const { frames } = fakePage();
    await import("./main");
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    const hear = createViewer.mock.calls[0][4] as (text: string) => void;

    for (const [index, focused] of ["Screen_Minitel", null, "Screen_Checklist", null].entries()) {
      viewing(focused);
      frames[index](index * 1000);
    }
    expect(viewer.say).toHaveBeenLastCalledWith(miraLines({ step: 3, skipped: false }));
    dispatch({ type: "standby", device: "lab", standby: true });
    dispatch({ type: "deploy", machine: "mule", deployed: true });
    viewing("Screen_Alerts");
    frames[4](4000);
    hear("ETAT");
    hear("POURQUOI");
    expect(viewer.say).toHaveBeenLastCalledWith(miraLines({ step: 8, skipped: false }));
    expect(shown()).toMatchObject({ minute: 300, devices: { lab: { standby: true } } });

    frames[5](14000);
    expect(shown().minute).toBeGreaterThan(300);
    expect(shown().vigilance.idleSeconds).toBe(10);
  });

  it("shows its steps on the visor, the current one with what to do, until it is over", async () => {
    const { frames, readouts, press } = fakePage();
    await import("./main");
    const panel = readouts.get("#tutorial");
    const items = vi.mocked(readouts.get('[data-tutorial="steps"]')!.replaceChildren).mock.calls[0] as {
      textContent: string;
      className: string;
    }[];

    expect(readouts.get('[data-tutorial="skip"]')?.textContent).toBe("F2 : passer le tutoriel");
    viewing("Screen_Minitel");
    frames[0](0);
    viewing(null);
    frames[1](1000);
    expect(panel).toMatchObject({ hidden: false });
    expect(items).toHaveLength(8);
    expect(items.slice(0, 3)).toMatchObject([
      { textContent: "Quitter le Minitel", className: "done" },
      { textContent: "Ouvrir une TV", className: "current" },
      { className: "todo" },
    ]);
    expect(readouts.get('[data-tutorial="action"]')?.textContent).toContain("Check-list");

    press("F2", "F2");
    frames[2](2000);
    expect(panel).toMatchObject({ hidden: true });
    expect(readouts.get('[data-tutorial="action"]')?.textContent).toBe("");
  });

  it("is skipped with its key at any time, once", async () => {
    const { frames, press, preventDefault } = fakePage();
    await import("./main");

    press("F2", "F2");
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(viewer.say).toHaveBeenLastCalledWith(miraLines(advance(TUTORIAL_START, { kind: "skip" })));
    press("F2", "F2");
    expect(viewer.say).toHaveBeenCalledTimes(2);
    expect(viewer.type).not.toHaveBeenCalled();
    frames[0](10000);
    expect(shown().minute).toBeGreaterThan(300);
  });
});
