import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { type MissionState, startMission } from "./game/state";
import type { Suggestion } from "./mira/suggestions";
import { MODEL_NAMES } from "./scene/assets";
import { HELD_BACK, NUDGE, openingLines } from "./view/tutorial";

/** What MIRA says as the game opens. */
const OPENING = openingLines(startMission(2019));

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
  sight: vi.fn(() => null),
  resize: vi.fn(),
  click: vi.fn(),
  leave: vi.fn(),
  type: vi.fn((_key: string, _code: string) => false),
  release: vi.fn(),
  focusOn: vi.fn(),
  say: vi.fn(),
  hush: vi.fn(),
};
const createViewer = vi.fn((..._args: unknown[]) => viewer);
const loadAsync = vi.fn(async (url: string) => ({ scene: { url } }));
const setPixelRatio = vi.fn();
const shadowMap = { enabled: false };

vi.mock("./viewer", () => ({ createViewer }));
/** MIRA's suggestions, set by each test: none unless it says otherwise. */
const { suggest } = vi.hoisted(() => ({ suggest: vi.fn((_mission: MissionState): Suggestion[] => []) }));
vi.mock("./mira/suggestions", async (original) => ({ ...(await original<object>()), suggest }));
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
  interface Readout {
    textContent: string;
    hidden?: boolean;
    replaceChildren: (...items: unknown[]) => void;
    style: { setProperty: (name: string, value: string) => void };
    classList: { toggle: (name: string, on: boolean) => void };
  }
  const readouts = new Map<string, Readout>();
  const setProperty = vi.fn();
  const toggle = vi.fn();
  const frames: ((milliseconds: number) => void)[] = [];
  const button = (dataset: Record<string, string>) => {
    const clicks: (() => void)[] = [];
    return {
      dataset,
      hidden: false,
      textContent: "",
      addEventListener: (_type: string, listener: () => void) => clicks.push(listener),
      click: () => clicks.forEach((listener) => listener()),
    };
  };
  const buttons = ["resume", "skip", "day", "raid"].map((choice) => button({ pause: choice }));
  const answers = ["yes", "no"].map((answer) => button({ proposalAnswer: answer }));
  const knobs = ["softer", "louder", "mute"].map((knob) => button({ sound: knob }));
  const endings = ["day", "raid"].map((choice) => button({ endingChoice: choice }));
  const lists: Record<string, unknown[]> = {
    "[data-pause]": buttons,
    "[data-proposal-answer]": answers,
    "[data-sound]": knobs,
    "[data-ending-choice]": endings,
  };
  const page = {
    pointerLockElement: null as unknown,
    exitPointerLock: vi.fn(() => {
      page.pointerLockElement = null;
    }),
    body: { classList: { toggle }, style: { setProperty } },
    addEventListener: listen,
    createElement: vi.fn((tag: string) => ({ tag })),
    querySelectorAll: (selector: string) => lists[selector] ?? [],
    querySelector: (selector: string) => {
      if (selector === "#view") {
        return canvas;
      }
      const readout = readouts.get(selector) ?? {
        textContent: "",
        replaceChildren: vi.fn(),
        style: { setProperty: vi.fn() },
        classList: { toggle: vi.fn() },
      };
      readouts.set(selector, readout);
      return readout;
    },
  };
  vi.stubGlobal("document", page);
  // No storage: the settings of the sound last the test only.
  vi.stubGlobal("localStorage", undefined);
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
  const release = (code: string, key = "") => listeners.get("keyup")?.(event(0, 0, "", code, key));
  /** Leaves the first screen with its key, then forgets the keys pressed so far. */
  const start = () => {
    press("Enter", "Enter");
    preventDefault.mockClear();
  };
  /** Opens the pause menu on Escape, the way the browser lets the page see it when it holds no pointer. */
  const pause = () => press("Escape", "Escape");
  /** Skips the tutorial the way a returning player does, so that the mission runs from the first frame. */
  const skipTutorial = () => {
    start();
    pause();
    press("Digit2", "2");
  };
  /** Real time of the last frame played by `step`, in milliseconds. */
  let now = 0;
  /** Plays one more frame some real seconds after the last one played this way. */
  const step = (seconds = 1) => {
    now += seconds * 1000;
    frames.at(-1)!(now);
  };
  /** Plays a frame a second until something shows, for at most some seconds; tells whether it showed. */
  const playUntil = (shows: () => boolean, most = 600) => {
    for (let second = 0; second < most && !shows(); second += 1) {
      step();
    }
    return shows();
  };
  const menu = () => readouts.get("#pause");
  const firstScreen = () => readouts.get("#start");
  const shownEntries = () => buttons.filter(({ hidden }) => !hidden).map(({ textContent }) => textContent);
  return {
    page,
    canvas,
    readouts,
    toggle,
    setProperty,
    frames,
    fire,
    press,
    release,
    preventDefault,
    buttons,
    answers,
    knobs,
    endings,
    step,
    playUntil,
    start,
    pause,
    skipTutorial,
    menu,
    firstScreen,
    shownEntries,
  };
}

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  suggest.mockReturnValue([]);
  // Whatever the .env of the machine says, the game plays without a backend unless a test sets one.
  vi.stubEnv("VITE_BACKEND_URL", "");
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.unstubAllEnvs();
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
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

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
  frames[0](2000);
  expect(shown().survey.drone).toBeNull();
  skipTutorial();
  dispatch({ type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 });
  frames[1](4000);
  expect(shown().survey).toMatchObject({ drone: "drone1", strafe: 0, thrust: 1 });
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

describe("the first screen", () => {
  it("is black with no menu, and holds the game until the start", async () => {
    const { frames, menu, firstScreen, press, fire } = fakePage();
    await import("./main");

    frames[0](30000);
    expect(firstScreen()).toMatchObject({ hidden: false });
    expect(menu()).toMatchObject({ hidden: true });
    expect(viewer.render).toHaveBeenLastCalledWith(0, expect.objectContaining({ minute: 300 }));
    press("Digit2", "2");
    press("Tab", "Tab");
    fire("pointermove", 10, 5, "touch");
    expect(viewer.type).not.toHaveBeenCalled();
    expect(viewer.leave).not.toHaveBeenCalled();
    expect(viewer.look).not.toHaveBeenCalled();
  });

  it("stays when the pointer is let go before the start", async () => {
    const { frames, page, fire, firstScreen } = fakePage();
    await import("./main");

    page.pointerLockElement = null;
    fire("pointerlockchange");
    frames[0](1000);
    expect(firstScreen()).toMatchObject({ hidden: false });
    expect(viewer.leave).not.toHaveBeenCalled();
  });

  it("starts on Enter or Space, takes the pointer, and runs the scene from then on", async () => {
    const { canvas, frames, menu, firstScreen, press, preventDefault } = fakePage();
    await import("./main");

    frames[0](30000);
    press("Space", " ");
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
    frames[1](32000);
    expect(firstScreen()).toMatchObject({ hidden: true });
    expect(menu()).toMatchObject({ hidden: true });
    expect(viewer.render).toHaveBeenLastCalledWith(2, expect.anything());
  });

  it("starts on a click on the scene, without opening what lies under the cursor", async () => {
    const { canvas, fire, frames, menu, firstScreen } = fakePage();
    await import("./main");

    fire("click", 960, 180);
    expect(viewer.click).not.toHaveBeenCalled();
    expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
    frames[0](1000);
    expect(firstScreen()).toMatchObject({ hidden: true });
    expect(menu()).toMatchObject({ hidden: true });
  });
});

it("takes the pointer once started, so that no cursor is shown", async () => {
  const { canvas, page, fire, frames, menu, start } = fakePage();
  await import("./main");

  start();
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
  page.pointerLockElement = canvas;
  fire("pointerlockchange");
  frames[0](1000);
  expect(menu()).toMatchObject({ hidden: true });
});

it("opens the monitor under the pointer on a click with the cursor, while the pointer was never taken", async () => {
  const { fire, start } = fakePage();
  await import("./main");
  start();

  fire("click", 960, 180);
  expect(viewer.click).toHaveBeenLastCalledWith(0.5, 0.5);
});

it("opens the monitor under the reticle once the pointer is taken", async () => {
  const { canvas, page, fire, start } = fakePage();
  await import("./main");
  start();

  page.pointerLockElement = canvas;
  fire("click", 960, 180);
  expect(viewer.click).toHaveBeenLastCalledWith(0, 0);
  expect(canvas.requestPointerLock).toHaveBeenCalledOnce();
});

describe("the pause menu", () => {
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  it("opens when the pointer is let go, on the screen in view, and stands the game still", async () => {
    const { canvas, page, fire, frames, menu, shownEntries, skipTutorial } = fakePage();
    await import("./main");
    skipTutorial();
    page.pointerLockElement = canvas;
    fire("pointerlockchange");

    frames[0](10000);
    const minute = shown().minute;
    expect(menu()).toMatchObject({ hidden: true });
    page.pointerLockElement = null;
    fire("pointerlockchange");
    frames[1](70000);
    expect(viewer.leave).not.toHaveBeenCalled();
    expect(menu()).toMatchObject({ hidden: false });
    expect(shownEntries()).toEqual(["1 · Reprendre", "3 · Recommencer le jour", "4 · Recommencer le raid"]);
    expect(viewer.render).toHaveBeenLastCalledWith(10, expect.anything());
    expect(shown()).toMatchObject({ minute, vigilance: { idleSeconds: 10 } });
  });

  it("opens on Escape when the browser lets the page see it", async () => {
    const { frames, menu, start, pause, preventDefault } = fakePage();
    await import("./main");
    start();

    pause();
    expect(preventDefault).toHaveBeenCalledOnce();
    expect(viewer.leave).not.toHaveBeenCalled();
    frames[0](1000);
    expect(menu()).toMatchObject({ hidden: false });
  });

  it("offers to skip the visit while it runs", async () => {
    const { frames, start, pause, shownEntries } = fakePage();
    await import("./main");
    start();
    pause();

    frames[0](1000);
    expect(shownEntries()).toEqual([
      "1 · Reprendre",
      "2 · Passer la visite",
      "3 · Recommencer le jour",
      "4 · Recommencer le raid",
    ]);
  });

  it("gives no key nor pointer move to the game while open, and Escape again changes nothing", async () => {
    const { fire, press, start, pause, preventDefault } = fakePage();
    await import("./main");
    start();
    pause();

    press("KeyA", "a");
    press("Space", " ");
    press("Digit5", "5");
    pause();
    fire("pointermove", 10, 5, "touch");
    expect(viewer.type).toHaveBeenCalledTimes(1);
    expect(viewer.leave).not.toHaveBeenCalled();
    expect(viewer.look).not.toHaveBeenCalled();
    expect(preventDefault).toHaveBeenCalledOnce();
  });

  it("resumes on 1, and takes the pointer back", async () => {
    const { canvas, frames, press, start, pause, menu } = fakePage();
    await import("./main");
    start();
    pause();
    frames[0](1000);

    press("Numpad1", "1");
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
    frames[1](3000);
    expect(menu()).toMatchObject({ hidden: true });
    expect(viewer.render).toHaveBeenLastCalledWith(2, expect.anything());
  });

  it("resumes on a click on its entry, or on the scene, without opening a monitor", async () => {
    const { canvas, fire, buttons, start, pause } = fakePage();
    await import("./main");
    start();

    pause();
    buttons[0].click();
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
    pause();
    fire("click", 960, 180);
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
    expect(viewer.click).not.toHaveBeenCalled();
    fire("click", 960, 180);
    expect(viewer.click).toHaveBeenCalledOnce();
  });

  it("only takes the pointer back on a click without it, once it was taken", async () => {
    const { canvas, page, fire, start } = fakePage();
    await import("./main");
    start();
    page.pointerLockElement = canvas;
    fire("pointerlockchange");
    page.pointerLockElement = null;
    fire("pointerlockchange");
    fire("click");

    fire("click", 960, 180);
    expect(viewer.click).not.toHaveBeenCalled();
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
  });

  it("lets the game run with the cursor when the first pointer is refused", async () => {
    const { canvas, frames, start, menu } = fakePage();
    canvas.requestPointerLock.mockReturnValueOnce(Promise.reject(new DOMException("no lock", "NotSupportedError")));
    await import("./main");

    start();
    await Promise.resolve();
    await Promise.resolve();
    frames[0](1000);
    expect(menu()).toMatchObject({ hidden: true });
  });

  it("opens again when the browser refuses the pointer it gave before, right after Escape", async () => {
    const { canvas, page, fire, frames, press, start, menu } = fakePage();
    await import("./main");
    start();
    page.pointerLockElement = canvas;
    fire("pointerlockchange");
    page.pointerLockElement = null;
    fire("pointerlockchange");

    canvas.requestPointerLock.mockReturnValueOnce(Promise.reject(new DOMException("exited the lock", "SecurityError")));
    press("Digit1", "1");
    await Promise.resolve();
    await Promise.resolve();
    frames[0](1000);
    expect(menu()).toMatchObject({ hidden: false });
  });

  it("waits for it to close before telling the tutorial that the view changed", async () => {
    const { frames, start, pause, press } = fakePage();
    await import("./main");
    start();
    frames[0](0);

    pause();
    viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Minitel" });
    frames[1](1000);
    expect(viewer.say).toHaveBeenCalledOnce();
    press("Digit1", "1");
    viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Minitel" });
    frames[2](2000);
    expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["LE PUPITRE DE COMMANDE EST DESSOUS."]));
  });

  it("restarts the raid and the visit from the start on 4, or on a click on its entry", async () => {
    const { canvas, frames, press, buttons, skipTutorial, pause } = fakePage();
    await import("./main");
    skipTutorial();
    frames[0](100000);
    expect(shown().minute).toBeGreaterThan(300);

    pause();
    press("Digit4", "4");
    expect(viewer.focusOn).toHaveBeenLastCalledWith("Screen_Minitel");
    expect(viewer.say).toHaveBeenLastCalledWith(OPENING);
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
    // A minute of the visit again: the clock of the new raid runs at the pace of a real one.
    frames[1](160000);
    expect(shown()).toMatchObject({ day: 1, vigilance: { idleSeconds: 0 } });
    expect(shown().minute).toBeCloseTo(301);

    pause();
    buttons[3].click();
    expect(viewer.focusOn).toHaveBeenCalledTimes(3);
  });

  it("plays the day again from its dawn on 3, the visit left as it is, after its title on black", async () => {
    const { canvas, frames, press, readouts, buttons, skipTutorial, pause } = fakePage();
    await import("./main");
    skipTutorial();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    frames[0](100000);
    dispatch({ type: "standby", device: "lab", standby: true });
    frames[1](101000);
    expect(shown().devices.lab.standby).toBe(true);

    pause();
    press("Digit3", "3");
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
    frames[2](102000);
    // The title of the day does not hold the clock: one second of it went by.
    expect(shown()).toMatchObject({ day: 1, devices: { lab: { standby: false } } });
    expect(shown().minute).toBeCloseTo(300 + 900 / 270);
    expect(viewer.focusOn).toHaveBeenCalledOnce();
    expect(readouts.get("#nightfall")).toMatchObject({ hidden: false });
    expect(readouts.get('[data-nightfall="title"]')?.textContent).toBe(
      "JOUR 1 / 4 · 05:00\nCARTOGRAPHIER LE CANYON",
    );

    pause();
    buttons[2].click();
    frames[3](103000);
    expect(viewer.focusOn).toHaveBeenCalledOnce();
  });
});

it("goes back to the seat on Space, a key the browser leaves to the page", async () => {
  const { press, preventDefault, start } = fakePage();
  await import("./main");
  start();

  press("Space");
  expect(viewer.leave).toHaveBeenCalledOnce();
  expect(preventDefault).toHaveBeenCalledOnce();
});

it("goes back to the seat on Tab, the way back from the Minitel", async () => {
  const { press, start } = fakePage();
  await import("./main");
  start();

  press("Tab", "Tab");
  expect(viewer.type).toHaveBeenCalledWith("Tab", "Tab");
  expect(viewer.leave).toHaveBeenCalledOnce();
});

it("types on the Minitel the keys it takes, Space and digits included, without going back", async () => {
  const { press, preventDefault, start } = fakePage();
  await import("./main");
  start();

  viewer.type.mockReturnValueOnce(true);
  press("Space", " ");
  viewer.type.mockReturnValueOnce(true);
  press("Digit2", "2");
  expect(viewer.type).toHaveBeenCalledWith(" ", "Space");
  expect(viewer.type).toHaveBeenCalledWith("2", "Digit2");
  expect(preventDefault).toHaveBeenCalledTimes(2);
  expect(viewer.leave).not.toHaveBeenCalled();
  expect(viewer.say).toHaveBeenCalledOnce();
});

it("leaves the shortcuts of the browser alone, but types with AltGr", async () => {
  const { press, start } = fakePage();
  await import("./main");
  start();

  press("KeyR", "r", { ctrlKey: true });
  press("KeyC", "c", { metaKey: true });
  expect(viewer.type).not.toHaveBeenCalled();
  press("Digit0", "@", { ctrlKey: true, altKey: true });
  expect(viewer.type).toHaveBeenCalledWith("@", "Digit0");
});

it("hands the keys pressed and released to the viewer by their place on the keyboard, for the stick", async () => {
  const { press, release, start } = fakePage();
  await import("./main");
  start();

  press("KeyW", "z");
  expect(viewer.type).toHaveBeenCalledWith("z", "KeyW");
  release("KeyW", "z");
  expect(viewer.release).toHaveBeenCalledWith("KeyW");
});

it("ignores the other keys", async () => {
  const { press, preventDefault, start } = fakePage();
  await import("./main");
  start();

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
  expect(toggle).toHaveBeenLastCalledWith("focused", false);
  expect(readouts.get('[data-hud="aim"]')?.textContent).toBe("Labo : mettre en veille");

  viewer.render.mockReturnValueOnce({ glitch: 0, focused: "Screen_Minitel", aim: "" });
  frames[1](2000);
  expect(toggle).toHaveBeenLastCalledWith("focused", true);
  expect(readouts.get('[data-hud="aim"]')?.textContent).toBe("");
});

it("turns the head only while the pointer is taken, or by touch", async () => {
  const { canvas, page, fire, start } = fakePage();
  await import("./main");
  start();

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

it("shows the objective of the day on the visor once the visit is over, with the step to do now", async () => {
  const { frames, readouts, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

  frames[0](1000);
  expect(readouts.get("#guide")?.textContent).toBe(
    [
      "Jour 1 · Cartographier le canyon",
      "[X] 1. Lancer un drone",
      " >  2. Photographier le canyon 0 / 3",
      "       Écran drone : suis le repère PHOTO, touche P",
      "[ ] 3. Le QG analyse les photos 0 %",
      "[ ] 4. Envoyer la mule explorer le canyon",
    ].join("\n"),
  );
});

it("runs the mission clock: a day of watch in four and a half minutes, then stops at dusk", async () => {
  const { frames, readouts, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();

  frames[0](135000);
  expect(readouts.get('[data-hud="clock"]')?.textContent).toBe("12:30");
  expect(viewer.render).toHaveBeenLastCalledWith(135, expect.objectContaining({ day: 1, minute: 750 }));
});

describe("the end of a day", () => {
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
  let readouts: () => ReturnType<typeof fakePage>["readouts"];
  const text = (selector: string) => readouts().get(selector)?.textContent ?? "";

  /** Starts the game without the visit, and plays it to the black screen of the first evening. */
  async function toDusk() {
    const page = fakePage();
    readouts = () => page.readouts;
    await import("./main");
    page.skipTutorial();
    // The countdowns of the crises hold the clock some seconds more than the day lasts.
    expect(page.playUntil(() => shown()?.minute === 1200, 400)).toBe(true);
    return page;
  }

  it("stops the clock at dusk and fades the picture to black", async () => {
    const { step } = await toDusk();
    expect(shown()).toMatchObject({ day: 1, minute: 1200, outcome: "running" });
    expect(text('[data-hud="clock"]')).toBe("20:00");
    const black = vi.mocked(readouts().get("#nightfall")!.style.setProperty);
    expect(black).toHaveBeenLastCalledWith("--black", "0.000");
    step(0.75);
    expect(black).toHaveBeenLastCalledWith("--black", "0.500");
    expect(text('[data-nightfall="lines"]')).toBe("");
  });

  it("types MIRA's recap on black, shows it all on a key, then asks to go on", async () => {
    const { step, press } = await toDusk();
    step(2);
    expect(text('[data-nightfall="lines"]').startsWith("MIRA> ")).toBe(true);
    expect(text('[data-nightfall="lines"]').length).toBeLessThan(60);
    expect(text('[data-nightfall="prompt"]')).toBe("");
    press("KeyW", "z");
    step(0);
    expect(viewer.type).not.toHaveBeenCalledWith("z", "KeyW");
    expect(text('[data-nightfall="lines"]')).toContain("MIRA> FIN DU JOUR 1.");
    expect(text('[data-nightfall="lines"]')).toContain("DEMAIN : NETTOYER LES PANNEAUX");
    expect(text('[data-nightfall="prompt"]')).toBe("ESPACE OU CLIC : JOUR 2");
    step(60);
    expect(shown()).toMatchObject({ day: 1, minute: 1200 });
  });

  it("goes on to the new day on a click: its title on black, then the picture and the clock", async () => {
    const { step, fire, playUntil } = await toDusk();
    expect(playUntil(() => text('[data-nightfall="prompt"]') !== "", 60)).toBe(true);
    fire("click");
    step(0);
    expect(shown()).toMatchObject({ day: 2, minute: 300 });
    expect(text('[data-hud="day"]')).toBe("Jour 2 / 4 · Désert du Namib");
    expect(text('[data-hud="clock"]')).toBe("05:00");
    expect(text('[data-nightfall="title"]')).toBe("JOUR 2 / 4 · 05:00\nNETTOYER LES PANNEAUX SOLAIRES");
    expect(text('[data-nightfall="lines"]')).toBe("");
    step(2);
    expect(shown().minute).toBe(300);
    step(2);
    expect(readouts().get("#nightfall")).toMatchObject({ hidden: true });
    step(1);
    expect(shown().minute).toBeGreaterThan(300);
    expect(viewer.click).not.toHaveBeenCalled();
  });

  it("pauses on Escape or when the pointer is lost, hidden behind the menu, and goes on once resumed", async () => {
    const { step, pause, press, page, canvas, fire } = await toDusk();
    step(2);
    pause();
    step(5);
    expect(readouts().get("#pause")).toMatchObject({ hidden: false });
    expect(readouts().get("#nightfall")).toMatchObject({ hidden: true });
    const typed = text('[data-nightfall="lines"]');
    step(5);
    expect(text('[data-nightfall="lines"]')).toBe(typed);
    press("Digit1", "1");
    page.pointerLockElement = canvas;
    fire("pointerlockchange");
    step(1);
    expect(readouts().get("#nightfall")).toMatchObject({ hidden: false });
    expect(text('[data-nightfall="lines"]').length).toBeGreaterThan(typed.length);
    page.pointerLockElement = null;
    fire("pointerlockchange");
    step(1);
    expect(readouts().get("#pause")).toMatchObject({ hidden: false });
  });

  it("plays the new day again from its own dawn", async () => {
    const { step, press, pause, playUntil } = await toDusk();
    playUntil(() => text('[data-nightfall="prompt"]') !== "", 60);
    press("Space", " ");
    step(10);
    expect(shown().day).toBe(2);
    expect(shown().minute).toBeGreaterThan(300);
    pause();
    press("Digit3", "3");
    step(0);
    expect(shown()).toMatchObject({ day: 2, minute: 300 });
  });
});

describe("the end of the raid", () => {
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  it("tells a lost day in plain words, frees the cursor, and plays the day again from its dawn on 1", async () => {
    const { canvas, page, fire, readouts, press, endings, playUntil, step, skipTutorial } = fakePage();
    await import("./main");
    skipTutorial();
    page.pointerLockElement = canvas;
    fire("pointerlockchange");
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    dispatch({ type: "standby", device: "climate", standby: true });

    expect(playUntil(() => readouts.get("#ending")?.hidden === false)).toBe(true);
    expect(shown()).toMatchObject({ day: 1, outcome: "lost", lossReason: "heat" });
    expect(readouts.get("#guide")?.textContent).toBe("");
    expect(readouts.get('[data-ending="title"]')?.textContent).toBe("Stéphane n'a pas tenu");
    expect(readouts.get('[data-ending="reason"]')?.textContent).toContain("Coup de chaleur");
    expect(readouts.get('[data-ending="recap"]')?.textContent).toBe("");
    expect(endings.map(({ hidden, textContent }) => [hidden, textContent])).toEqual([
      [false, "1 · Recommencer le jour 1"],
      [false, "2 · Recommencer le raid"],
    ]);
    expect(page.exitPointerLock).toHaveBeenCalledOnce();
    fire("pointerlockchange");
    expect(readouts.get("#pause")).toMatchObject({ hidden: true });

    fire("click", 960, 180);
    press("Escape", "Escape");
    press("KeyA", "a");
    step();
    expect(viewer.click).not.toHaveBeenCalled();
    expect(viewer.type).not.toHaveBeenCalledWith("a", "KeyA");
    expect(readouts.get("#pause")).toMatchObject({ hidden: true });
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);

    press("Digit1", "1");
    step(0);
    expect(shown()).toMatchObject({ day: 1, minute: 300, outcome: "running", devices: { climate: { standby: false } } });
    expect(readouts.get("#ending")).toMatchObject({ hidden: true });
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(3);
  });

  it("plays the raid again from the start, its visit too, on a click on its entry", async () => {
    const { readouts, endings, playUntil, step, skipTutorial } = fakePage();
    await import("./main");
    skipTutorial();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    dispatch({ type: "standby", device: "climate", standby: true });
    playUntil(() => readouts.get("#ending")?.hidden === false);

    endings[1].click();
    step(0);
    expect(shown()).toMatchObject({ day: 1, minute: 300, outcome: "running" });
    expect(viewer.focusOn).toHaveBeenCalledTimes(2);
    expect(viewer.say).toHaveBeenCalled();
  });

  it("ends the raid after four evenings on MIRA's last recap, the days played again counted, and replays on 1", async () => {
    const { readouts, endings, playUntil, step, press, pause, skipTutorial } = fakePage();
    await import("./main");
    skipTutorial();
    const prompt = () => readouts.get('[data-nightfall="prompt"]')?.textContent ?? "";
    const over = () => readouts.get("#ending")?.hidden === false;
    playUntil(() => shown()?.minute > 400);
    pause();
    press("Digit3", "3");
    for (let evening = 0; evening < 4 && !over(); evening += 1) {
      playUntil(() => prompt() !== "" || over());
      press("Space", " ");
      step(0);
    }

    expect(shown()).toMatchObject({ day: 4, outcome: "won" });
    expect(over()).toBe(true);
    expect(readouts.get('[data-ending="title"]')?.textContent).toBe("RAID TERMINE · 4 JOURS DANS LE NAMIB");
    const recap = readouts.get('[data-ending="recap"]')?.textContent;
    expect(recap).toContain("MIRA> 4 JOURS TENUS.");
    expect(recap).toContain("JOURS RECOMMENCES : 1.");
    expect(vi.mocked(readouts.get("#ending")!.classList.toggle)).toHaveBeenLastCalledWith("won", true);
    expect(endings.map(({ hidden, textContent }) => [hidden, textContent])).toEqual([
      [true, ""],
      [false, "1 · Rejouer"],
    ]);
    press("Digit1", "1");
    expect(viewer.focusOn).toHaveBeenCalledTimes(2);
  });
});

it("records the finished mission and shows the record of the camp", async () => {
  const { readouts, playUntil, step, skipTutorial } = fakePage();
  const fetch = vi.fn(async (url: string) => ({
    status: 201,
    ok: true,
    json: async () => (url.endsWith("/best") ? { runs: [{ score: 4 }] } : { id: 1 }),
  }));
  vi.stubGlobal("fetch", fetch);
  await import("./main");
  skipTutorial();
  const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
  dispatch({ type: "standby", device: "climate", standby: true });

  expect(playUntil(() => readouts.get("#ending")?.hidden === false)).toBe(true);
  await new Promise((resolve) => setTimeout(resolve, 0));
  step();

  expect(fetch).toHaveBeenCalledWith("/api/runs", expect.objectContaining({ method: "POST" }));
  expect(fetch.mock.calls.filter(([url]) => url === "/api/runs")).toHaveLength(1);
  expect(readouts.get("[data-run-record]")?.textContent).toBe("Record du camp : 4 / 4 jours tenus");
});

it("reports the errors of the page to the backend", async () => {
  const { fire } = fakePage();
  const fetch = vi.fn(async () => ({ status: 204 }));
  vi.stubGlobal("fetch", fetch);
  await import("./main");

  fire("error");
  await new Promise((resolve) => setTimeout(resolve, 0));

  expect(fetch).toHaveBeenCalledWith("/api/client-errors", expect.objectContaining({ method: "POST", keepalive: true }));
  expect(JSON.parse((fetch.mock.calls[0] as unknown as [string, { body: string }])[1].body)).toMatchObject({
    kind: "error",
    message: "Unknown error",
    page: "/",
  });
});

it("stops the clock on the kit check of the first morning, and lets its countdown run out in real time", async () => {
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;

  frames[0](1000);
  frames[1](20000);
  expect(shown()).toMatchObject({ day: 1, crises: [{ kind: "kit", secondsLeft: 30 }] });
  const stopped = shown().minute;

  frames[2](30000);
  expect(shown()).toMatchObject({ minute: stopped, crises: [{ secondsLeft: 20 }] });

  frames[3](55000);
  expect(shown().crises).toEqual([]);
  expect(shown().kit).toMatchObject({ day: 1, fixed: false });
  expect(shown().minute).toBeGreaterThan(stopped);
});

it("answers the crisis open with the number of an option typed on the Minitel", async () => {
  const { frames, skipTutorial } = fakePage();
  await import("./main");
  skipTutorial();
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
  const hear = createViewer.mock.calls[0][4] as (text: string, claimed: boolean) => void;
  frames[0](1000);
  frames[1](20000);
  expect(shown().crises).toHaveLength(1);
  hear("3", false);
  hear("1", false);
  frames[2](20100);
  expect(shown().crises).toEqual([]);
  expect(shown().decisions.at(-1)).toMatchObject({ option: 0, by: "explorer" });
});

it("marks a crisis waiting on the HUD, blinking until Stéphane looks at it on the Minitel or Alerts", async () => {
  const { frames, readouts, skipTutorial, pause, press } = fakePage();
  await import("./main");
  skipTutorial();
  const mark = () => readouts.get("#alert") as unknown as { hidden: boolean; textContent: string; className: string };
  frames[0](1000);
  expect(mark()).toMatchObject({ hidden: true, textContent: "", className: "hud-alert" });
  frames[1](20000);
  expect(mark()).toMatchObject({
    hidden: false,
    textContent: "ALERTE · CONSULTE MIRA · 30 s",
    className: "hud-alert waiting",
  });
  viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Alerts" });
  frames[2](21000);
  expect(mark()).toMatchObject({ textContent: "Décide au Minitel ou aux Alertes · 29 s", className: "hud-alert" });
  frames[3](22000);
  expect(mark().className).toBe("hud-alert");
  // A mission started again opens its own crises, not looked at yet.
  pause();
  press("Digit4", "4");
  pause();
  press("Digit2", "2");
  frames[4](23000);
  expect(mark().hidden).toBe(true);
  frames[5](42000);
  expect(mark().className).toBe("hud-alert waiting");
});

describe("the tutorial", () => {
  const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
  const viewing = (focused: string | null) => viewer.render.mockReturnValueOnce({ ...seatedFrame, focused });

  it("opens on the Minitel, where MIRA starts talking", async () => {
    fakePage();
    await import("./main");

    expect(viewer.focusOn).toHaveBeenCalledWith("Screen_Minitel");
    expect(viewer.say).toHaveBeenCalledExactlyOnceWith(OPENING);
  });

  it("runs the mission clock at the pace of a real one while it runs, and holds the idle time", async () => {
    const { frames, start } = fakePage();
    await import("./main");
    start();

    frames[0](60000);
    expect(viewer.render).toHaveBeenLastCalledWith(60, expect.anything());
    expect(shown()).toMatchObject({ day: 1, vigilance: { idleSeconds: 0 } });
    expect(shown().minute).toBeCloseTo(301);
    frames[1](150000);
    expect(shown().minute).toBeCloseTo(302.5);
    expect(shown().vigilance.idleSeconds).toBe(0);
  });

  /** Plays the visit up to its flying step, a frame a second from the start of the frames played; returns the next. */
  const toFlying = (frames: ((milliseconds: number) => void)[], dispatch: (command: unknown) => void): number => {
    for (const [index, focused] of [null, "Screen_Minitel", "Screen_Aux_2", null].entries()) {
      viewing(focused);
      frames[index](index * 1000);
    }
    dispatch({ type: "economy", on: true });
    viewing("Screen_Alerts");
    frames[4](4000);
    viewing(null);
    frames[5](5000);
    return 6;
  };

  it("flies the survey drone only while its feed is in view", async () => {
    const { frames, start } = fakePage();
    await import("./main");
    start();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;

    const next = toFlying(frames, dispatch);
    expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["OUVRE L'ECRAN DRONE, EN BAS AU MILIEU."]));
    expect(shown().survey.drone).toBeNull();
    viewing("Screen_Drone");
    frames[next](6000);
    dispatch({ type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 });
    frames[next + 1](7000);
    const { x, z } = shown().survey;
    frames[next + 2](8000);
    expect(shown().survey).toMatchObject({ drone: "drone1", x, z });
    expect(shown().minute).toBeCloseTo(300 + 8 / 60);
  });

  it("is done by doing each step for real, then hands over the day and lets the mission run", async () => {
    const { frames, start } = fakePage();
    await import("./main");
    start();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    const hear = createViewer.mock.calls[0][4] as (text: string) => void;

    for (const [index, focused] of [null, "Screen_Minitel", "Screen_Aux_2", null].entries()) {
      viewing(focused);
      frames[index](index * 1000);
    }
    expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["CLIQUE SON LEVIER ECO."]));
    dispatch({ type: "economy", on: true });
    viewing("Screen_Alerts");
    frames[4](4000);
    dispatch({ type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 });
    viewing("Screen_Map");
    frames[5](5000);
    hear("ETAT");
    expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["LA VISITE EST FINIE. JOUR 1 : A TOI DE JOUER."]));
    expect(shown()).toMatchObject({ modes: { economy: true } });
    expect(shown().minute).toBeCloseTo(300 + 5 / 60);

    frames[6](15000);
    expect(shown().minute).toBeGreaterThan(301);
    expect(shown().vigilance.idleSeconds).toBe(10);
  });

  it("shows no list and no progress, only a line when MIRA waits at the Minitel", async () => {
    const { frames, readouts, start } = fakePage();
    await import("./main");
    start();
    const line = () => readouts.get("#nudge");

    frames[0](0);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
    frames[1](26000);
    expect(line()).toMatchObject({ hidden: false, textContent: NUDGE });
    viewing("Screen_Minitel");
    frames[2](27000);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
    expect(readouts.has("#tutorial")).toBe(false);
    expect(readouts.get("#guide")?.textContent).toBe("");
  });

  it("holds back an order the step does not ask for, and says so on the visor for 3 played seconds", async () => {
    const { frames, readouts, start } = fakePage();
    await import("./main");
    start();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    const line = () => readouts.get("#nudge");

    frames[0](1000);
    const before = shown();
    dispatch({ type: "standby", device: "lab", standby: true });
    dispatch({ type: "steer", thrust: 1, strafe: 0, climb: 0, yaw: 0 });
    frames[1](2000);
    expect(shown()).toMatchObject({ devices: before.devices, survey: before.survey, modes: before.modes });
    expect(line()).toMatchObject({ hidden: false, textContent: HELD_BACK });
    frames[2](3900);
    expect(line()).toMatchObject({ hidden: false, textContent: HELD_BACK });
    frames[3](4100);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
  });

  it("lets the answer to a crisis through, and every order once skipped, the visor then quiet", async () => {
    const { frames, readouts, start, pause, press } = fakePage();
    await import("./main");
    start();
    const dispatch = createViewer.mock.calls[0][3] as (command: unknown) => void;
    const line = () => readouts.get("#nudge");

    frames[0](1000);
    dispatch({ type: "choose", crisis: 1, option: 0 });
    frames[1](2000);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
    dispatch({ type: "standby", device: "lab", standby: true });
    pause();
    press("Digit2", "2");
    frames[2](2500);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
    dispatch({ type: "standby", device: "lab", standby: true });
    frames[3](3000);
    expect(shown().devices.lab.standby).toBe(true);
    expect(line()).toMatchObject({ hidden: true, textContent: "" });
  });

  it("is skipped from the pause menu, once, with the day handed over, and the game resumes", async () => {
    const { canvas, frames, press, start, pause, buttons } = fakePage();
    await import("./main");
    start();

    pause();
    press("Digit2", "2");
    expect(viewer.hush).toHaveBeenCalledOnce();
    expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["VISITE PASSEE. JOUR 1 :"]));
    expect(canvas.requestPointerLock).toHaveBeenCalledTimes(2);
    pause();
    press("Digit2", "2");
    buttons[1].click();
    expect(viewer.say).toHaveBeenCalledTimes(2);
    expect(viewer.type).not.toHaveBeenCalledWith("2");
    frames[0](10000);
    expect(shown().minute).toBeGreaterThan(300);
  });
});

describe("without a backend", () => {
  it("keeps MIRA scripted and shows neither the link nor a proposal", async () => {
    const { frames, readouts, skipTutorial, press } = fakePage();
    await import("./main");
    skipTutorial();
    const claims = createViewer.mock.calls[0][5] as (text: string) => boolean;
    const hear = createViewer.mock.calls[0][4] as (text: string, claimed: boolean) => void;

    expect(claims("que faire")).toBe(false);
    viewer.say.mockClear();
    hear("que faire", false);
    press("Digit1", "1");
    frames[0](1000);
    expect(viewer.say).not.toHaveBeenCalled();
    expect(readouts.get("[data-link]")).toMatchObject({ hidden: true, textContent: "" });
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });
  });
});

describe("MIRA's suggestions", () => {
  const LAB: Suggestion = {
    id: "energy-lab",
    priority: "urgent",
    text: "Le labo boit pour rien : mets-le en veille.",
    command: { type: "standby", device: "lab", standby: true },
    hint: "",
    effect: [],
    crisis: null,
  };
  const DRONE: Suggestion = {
    ...LAB,
    id: "objective-drone",
    priority: "useful",
    text: "La dune 7 attend.",
    command: null,
    hint: "Ouvre la vue drone.",
  };
  const text = (readouts: Map<string, { textContent: string }>, field: string) =>
    readouts.get(`[data-proposal="${field}"]`)?.textContent;

  it("stay silent during the visit, then come on the panel and the Minitel, accepted with O on any screen", async () => {
    suggest.mockReturnValue([LAB]);
    const { frames, readouts, start, pause, press, answers } = fakePage();
    await import("./main");
    const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
    start();
    frames[0](1000);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });
    expect(viewer.say).not.toHaveBeenCalledWith(["LE LABO BOIT POUR RIEN : METS-LE EN VEILLE."]);

    pause();
    press("Digit2", "2");
    frames[1](2000);
    expect(viewer.say).toHaveBeenCalledWith(["LE LABO BOIT POUR RIEN : METS-LE EN VEILLE."]);
    // A proposal shows from the next frame on.
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });
    frames[2](2100);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: false });
    expect(text(readouts, "source")).toBe("MIRA · urgent");
    expect(text(readouts, "order")).toBe("Mettre le labo en veille");
    expect(text(readouts, "reason")).toBe("Le labo boit pour rien : mets-le en veille.");
    expect(readouts.get('[data-proposal="keys"]')).toMatchObject({ hidden: false });
    expect(answers.map(({ hidden }) => hidden)).toEqual([false, false]);

    viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Alerts" });
    frames[3](2500);
    press("KeyO", "o");
    frames[4](3000);
    expect(shown().devices.lab.standby).toBe(true);
  });

  it("show what to do without an order as a hint, with nothing to accept", async () => {
    suggest.mockReturnValue([DRONE]);
    const { frames, readouts, skipTutorial, answers } = fakePage();
    await import("./main");
    skipTutorial();
    frames[0](1000);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: false });
    expect(text(readouts, "source")).toBe("MIRA conseille");
    expect(text(readouts, "order")).toBe("La dune 7 attend.");
    expect(text(readouts, "reason")).toBe("Ouvre la vue drone.");
    expect(readouts.get('[data-proposal="keys"]')).toMatchObject({ hidden: true, textContent: "" });
    expect(answers.map(({ hidden }) => hidden)).toEqual([true, true]);
  });

  it("say what to do now on coming back to the Minitel once the visit is over", async () => {
    suggest.mockReturnValue([DRONE]);
    const { frames, skipTutorial } = fakePage();
    await import("./main");
    skipTutorial();
    frames[0](1000);
    viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Minitel" });
    frames[1](1100);
    expect(viewer.say).toHaveBeenLastCalledWith(["MAINTENANT : LA DUNE 7 ATTEND.", "OUVRE LA VUE DRONE."]);
  });
});

describe("with a backend", () => {
  /** The WebSockets the game opened, with what it sent on each. */
  function fakeSockets() {
    const sockets: { url: string; sent: string[]; onmessage?: (event: { data: string }) => void }[] = [];
    vi.stubGlobal(
      "WebSocket",
      class {
        sent: string[] = [];
        constructor(readonly url: string) {
          sockets.push(this);
        }
        send(text: string) {
          this.sent.push(text);
        }
      },
    );
    return sockets;
  }

  it("opens the link of the QG once started, and shows its code on the Minitel and in the menu", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://backend:8080");
    const sockets = fakeSockets();
    const { frames, readouts, start } = fakePage();
    await import("./main");
    frames[0](0);
    expect(readouts.get("[data-link]")).toMatchObject({ hidden: false, textContent: "Liaison QG : hors ligne" });
    expect(sockets).toHaveLength(0);
    start();
    expect(sockets.map(({ url }) => url)).toEqual(["ws://backend:8080/api/link"]);

    sockets[0].onmessage?.({ data: JSON.stringify({ type: "paired", code: "K7QX2M" }) });
    frames[1](1000);
    expect(viewer.say).not.toHaveBeenCalledWith(expect.arrayContaining(["DONNE CE CODE AU QG."]));
    expect(readouts.get("[data-link]")?.textContent).toBe("Liaison QG : code K7QX2M");
  });

  it("puts the orders of the QG to Stéphane, who answers at the seat or with the buttons", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://backend:8080");
    const sockets = fakeSockets();
    const { frames, readouts, skipTutorial, press, answers, pause, buttons } = fakePage();
    await import("./main");
    skipTutorial();
    const shown = () => viewer.render.mock.lastCall?.[1] as MissionState;
    const request = (id: string, args: object) =>
      sockets[0].onmessage?.({ data: JSON.stringify({ type: "request", id, tool: "basculer_veille", args }) });

    frames[0](1000);
    request("1", { appareil: "lab", veille: true });
    expect(JSON.parse(sockets[0].sent[0])).toMatchObject({ id: "1", ok: true, data: { status: "pending" } });
    frames[1](2000);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });
    frames[2](4000);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: false });
    expect(readouts.get('[data-proposal="source"]')?.textContent).toBe("Le QG propose");
    expect(readouts.get('[data-proposal="order"]')?.textContent).toBe("Mettre le labo en veille");
    expect(readouts.get('[data-proposal="effect"]')?.textContent).toMatch(/^ENERGIE CE SOIR [+-]\d\.\d KWH · DELESTAGE/);
    expect(readouts.get('[data-proposal="time"]')?.textContent).toBe("20 s pour répondre");

    viewer.render.mockReturnValueOnce({ ...seatedFrame, focused: "Screen_Alerts" });
    frames[3](4500);
    press("Digit1", "1");
    expect(shown().devices.lab.standby).toBe(false);
    frames[4](5000);
    press("Digit1", "1");
    frames[5](5500);
    expect(shown().devices.lab.standby).toBe(true);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });

    request("2", { appareil: "climate", veille: true });
    frames[6](9000);
    answers[1].click();
    frames[7](9500);
    expect(shown().devices.climate.standby).toBe(false);
    request("3", { appareil: "climate", veille: true });
    pause();
    press("Digit3", "3");
    frames[8](20000);
    expect(readouts.get("#proposal")).toMatchObject({ hidden: true });
    expect(buttons).toHaveLength(4);
  });

  it("asks the gateway the open questions once the tutorial is over, MIRA thinking meanwhile", async () => {
    vi.stubEnv("VITE_BACKEND_URL", "http://backend:8080");
    fakeSockets();
    const fetch = vi.fn(async () => ({ status: 503, json: async () => ({}) }));
    vi.stubGlobal("fetch", fetch);
    const { skipTutorial } = fakePage();
    await import("./main");
    const claims = createViewer.mock.calls[0][5] as (text: string) => boolean;
    const hear = createViewer.mock.calls[0][4] as (text: string, claimed: boolean) => void;
    expect(claims("que faire")).toBe(false);
    skipTutorial();

    expect(claims("que faire")).toBe(true);
    hear("que faire", true);
    expect(viewer.say).toHaveBeenLastCalledWith(["..."]);
    await vi.waitFor(() => expect(viewer.say).toHaveBeenLastCalledWith(expect.arrayContaining(["JE N'AI PAS COMPRIS."])));
    expect(fetch).toHaveBeenCalledWith("http://backend:8080/api/session", expect.objectContaining({ method: "POST" }));
  });
});

describe("the sound", () => {
  const level = (readouts: ReturnType<typeof fakePage>["readouts"]) => readouts.get("[data-sound-level]")?.textContent;
  const mute = (readouts: ReturnType<typeof fakePage>["readouts"]) => readouts.get('[data-sound="mute"]')?.textContent;

  it("shows its level in the menu, turned by the buttons of the row", async () => {
    const { frames, knobs, readouts, fire } = fakePage();
    await import("./main");
    fire("pointerdown");

    frames[0](1000);
    expect(level(readouts)).toBe("Son : 60 %");
    expect(mute(readouts)).toBe("M · Couper");
    knobs[1].click();
    frames[1](1100);
    expect(level(readouts)).toBe("Son : 70 %");
    knobs[2].click();
    frames[2](1200);
    expect(level(readouts)).toBe("Son : coupé");
    expect(mute(readouts)).toBe("M · Remettre");
  });

  it("mutes on M in the menu and while playing, but not while a screen takes the key", async () => {
    const { frames, press, readouts, start } = fakePage();
    await import("./main");

    press("KeyM", "m");
    frames[0](1000);
    expect(level(readouts)).toBe("Son : coupé");
    start();
    press("KeyM", "m");
    frames[1](1100);
    expect(level(readouts)).toBe("Son : 60 %");
    viewer.type.mockReturnValueOnce(true);
    press("KeyM", "m");
    frames[2](1200);
    expect(level(readouts)).toBe("Son : 60 %");
  });
});
