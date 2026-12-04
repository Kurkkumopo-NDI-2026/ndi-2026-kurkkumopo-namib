import "./style.css";
import { WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import { applyCommand, type Command } from "./game/commands";
import { runCountdown } from "./game/decisions";
import { MISSION_MINUTES_PER_SECOND, startMission } from "./game/state";
import { flySurvey } from "./game/survey";
import { tick } from "./game/tick";
import { heedOrder, runVigilance } from "./game/vigilance";
import { MODEL_NAMES, modelUrl } from "./scene/assets";
import { ENDING_FIELDS, endingTexts } from "./view/ending";
import type { FocusTarget } from "./view/focus";
import { HUD_FIELDS, hudReadouts } from "./view/hud";
import {
  advance,
  isRunning,
  miraLines,
  SKIP_HINT,
  SKIP_KEY,
  TUTORIAL_START,
  type TutorialSignal,
  tutorialPanel,
} from "./view/tutorial";
import { createViewer } from "./viewer";

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const loader = new GLTFLoader();
const loaded = await Promise.all(
  MODEL_NAMES.map(async (name) => [name, (await loader.loadAsync(modelUrl(name))).scene] as const),
);
/** Orders from the cockpit change the mission the next frame shows, and may complete a step of the tutorial. */
const dispatch = (command: Command): void => {
  mission = applyCommand(mission, command);
  learn({ kind: "order", command });
};
const hear = (text: string): void => learn({ kind: "message", text });
const viewer = createViewer(new Map(loaded), renderer, () => document.createElement("canvas"), dispatch, hear);

/** The game opens on the Minitel, where MIRA leads the tutorial. The mission waits for it to end. */
let tutorial = TUTORIAL_START;
const learn = (signal: TutorialSignal): void => {
  const next = advance(tutorial, signal);
  if (next !== tutorial) {
    viewer.say(miraLines(next));
  }
  tutorial = next;
};
viewer.focusOn("Screen_Minitel");
viewer.say(miraLines(tutorial));

const fit = (): void => viewer.resize(window.innerWidth, window.innerHeight);
window.addEventListener("resize", fit);
fit();

/** The demo always replays the same mission. */
const DEMO_SEED = 2019;
let mission = startMission(DEMO_SEED);
let missionSeconds = 0;

const isLooking = (): boolean => document.pointerLockElement === canvas;
/** Set once the pointer has been taken: from then on, a click without it only takes it back. */
let hasLooked = false;
/** Any click or key shows the explorer is active, even when it gives no order. */
const stir = (): void => {
  mission = heedOrder(mission);
};
canvas.addEventListener("click", (event) => {
  stir();
  if (isLooking()) {
    viewer.click(0, 0);
    return;
  }
  if (!hasLooked) {
    viewer.click((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2);
  }
  // Refused right after Escape until the next click, which tries again.
  Promise.resolve(canvas.requestPointerLock()).catch(() => undefined);
});
document.addEventListener("pointerlockchange", () => {
  document.body.classList.toggle("looking", isLooking());
  if (isLooking()) {
    hasLooked = true;
  } else {
    viewer.leave();
  }
});
/** Tab goes back from the Minitel, where Space types a space. */
const BACK_KEYS = new Set(["Space", "Escape", "Tab"]);
document.addEventListener("keydown", (event) => {
  stir();
  // AltGr reports Ctrl and Alt together: it types characters, it is no shortcut.
  const shortcut = event.metaKey || (event.ctrlKey && !event.altKey);
  if (event.key === SKIP_KEY) {
    event.preventDefault();
    learn({ kind: "skip" });
  } else if (!shortcut && viewer.type(event.key)) {
    event.preventDefault();
  } else if (BACK_KEYS.has(event.code)) {
    event.preventDefault();
    viewer.leave();
  }
});
document.addEventListener("pointermove", (event) => {
  if (isLooking() || event.pointerType === "touch") {
    viewer.look(event.movementX, event.movementY);
  }
});

const readouts = HUD_FIELDS.map((field) => [field, document.querySelector(`[data-hud="${field}"]`)!] as const);
const aim = document.querySelector('[data-hud="aim"]')!;
const ending = document.querySelector<HTMLElement>("#ending")!;
const tutorialBox = document.querySelector<HTMLElement>("#tutorial")!;
const tutorialSteps = tutorialPanel(tutorial).steps.map(() => document.createElement("li"));
document.querySelector('[data-tutorial="steps"]')!.replaceChildren(...tutorialSteps);
const tutorialAction = document.querySelector('[data-tutorial="action"]')!;
document.querySelector('[data-tutorial="skip"]')!.textContent = SKIP_HINT;
/** Paints the steps of the tutorial on the visor, or hides them once it is over. */
const showTutorial = (): void => {
  const panel = tutorialPanel(tutorial);
  tutorialBox.hidden = !panel.shown;
  tutorialAction.textContent = panel.action;
  panel.steps.forEach(({ label, status }, rank) => {
    tutorialSteps[rank].textContent = label;
    tutorialSteps[rank].className = status;
  });
};
const endingLines = ENDING_FIELDS.map((field) => [field, document.querySelector(`[data-ending="${field}"]`)!] as const);
/** What filled the view on the last frame, to tell the tutorial when it changes. */
let focused: FocusTarget = null;
const frame = (milliseconds: number): void => {
  const seconds = milliseconds / 1000;
  const elapsed = isRunning(tutorial) ? 0 : seconds - missionSeconds;
  mission = runVigilance(mission, elapsed);
  mission = runCountdown(mission, elapsed);
  mission = flySurvey(mission, elapsed);
  mission = tick(mission, elapsed * MISSION_MINUTES_PER_SECOND);
  missionSeconds = seconds;
  const view = viewer.render(seconds, mission);
  if (view.focused !== focused) {
    focused = view.focused;
    learn({ kind: "view", view: focused });
  }
  document.body.style.setProperty("--glitch", view.glitch.toFixed(3));
  document.body.classList.toggle("focused", view.focused !== null);
  document.body.classList.toggle("typing", view.focused === "Screen_Minitel");
  aim.textContent = view.aim;
  const texts = hudReadouts(mission);
  for (const [field, element] of readouts) {
    element.textContent = texts[field];
  }
  showTutorial();
  ending.hidden = mission.outcome === "running";
  const endTexts = endingTexts(mission);
  for (const [field, element] of endingLines) {
    element.textContent = endTexts[field];
  }
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
