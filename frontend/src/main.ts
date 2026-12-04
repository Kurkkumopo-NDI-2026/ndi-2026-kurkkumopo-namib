import "./style.css";
import { WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Alert } from "./audio/cues";
import { createSound, MUTE_CODE } from "./audio/engine";
import { browserContext } from "./audio/player";
import { browserStore, type SoundKnob } from "./audio/settings";
import { applyCommand, type Command } from "./game/commands";
import { runCountdown } from "./game/decisions";
import { remembered } from "./game/projection";
import { MISSION_MINUTES_PER_SECOND, startMission } from "./game/state";
import { flySurvey } from "./game/survey";
import { playThrough } from "./game/tick";
import { heedOrder, runVigilance } from "./game/vigilance";
import { BROWSER_WIRES, createRemote } from "./mira/remote";
import { crisisAnswer, nowLines } from "./mira/reply";
import { suggest } from "./mira/suggestions";
import { apiUrl, browserPost } from "./report/api";
import { installErrorReporting } from "./report/errors";
import { browserGet, createRunRecorder } from "./report/runs";
import { MODEL_NAMES, modelUrl } from "./scene/assets";
import { ENDING_FIELDS, endingTexts } from "./view/ending";
import type { FocusTarget } from "./view/focus";
import { HUD_FIELDS, hudReadouts } from "./view/hud";
import { choiceOf, isPaused, letGo, PAUSE_START, type PauseChoice, pauseMenu, soundRow } from "./view/pause";
import {
  advance,
  isRunning,
  miraLines,
  SKIP_HINT,
  TUTORIAL_START,
  type TutorialSignal,
  tutorialPanel,
} from "./view/tutorial";
import { createViewer } from "./viewer";

const backend = import.meta.env.VITE_BACKEND_URL;
installErrorReporting(
  window,
  browserPost,
  apiUrl(backend, "/api/client-errors"),
  Date.now,
  () => globalThis.location?.pathname ?? "/",
);

const canvas = document.querySelector<HTMLCanvasElement>("#view")!;
const renderer = new WebGLRenderer({ canvas, antialias: true });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.shadowMap.enabled = true;

const loader = new GLTFLoader();
const loaded = await Promise.all(
  MODEL_NAMES.map(async (name) => [name, (await loader.loadAsync(modelUrl(name))).scene] as const),
);
/** The sound of the game, silent until the first key or click. */
const sound = createSound(browserContext, browserStore());
/** Orders from the cockpit change the mission the next frame shows, and may complete a step of the tutorial. */
const dispatch = (command: Command): void => {
  const before = mission;
  mission = applyCommand(mission, command);
  sound.order(command, before, mission);
  learn({ kind: "order", command });
};
/** MIRA writes on the Minitel, heard as she types. */
const say = (lines: readonly string[]): void => {
  viewer.say(lines);
  sound.say(lines);
};
/** MIRA through the backend, when one is set, and the orders she and the QG propose. */
const remote = createRemote(backend, BROWSER_WIRES, {
  mission: () => mission,
  dispatch,
  say,
  tutorialRunning: () => isRunning(tutorial),
});
const hear = (text: string, claimed: boolean): void => {
  sound.sent(text, claimed);
  learn({ kind: "message", text });
  remote.hear(text, claimed);
  // The number of an option typed on the Minitel answers the crisis, a vigilance check waiting or not.
  const answer = crisisAnswer(text, mission);
  if (answer) {
    dispatch({ type: "choose", ...answer });
  }
};
const viewer = createViewer(
  new Map(loaded),
  renderer,
  () => document.createElement("canvas"),
  dispatch,
  hear,
  remote.claims,
);

/** The game opens on the Minitel, where MIRA leads the tutorial. The mission waits for it to end. */
let tutorial = TUTORIAL_START;
/** Opens the tutorial on the Minitel, where MIRA starts it. */
const openTutorial = (): void => {
  tutorial = TUTORIAL_START;
  viewer.focusOn("Screen_Minitel");
  say(miraLines(tutorial));
};
const learn = (signal: TutorialSignal): void => {
  const next = advance(tutorial, signal);
  if (next !== tutorial) {
    say(miraLines(next));
  }
  tutorial = next;
};
openTutorial();

const fit = (): void => viewer.resize(window.innerWidth, window.innerHeight);
window.addEventListener("resize", fit);
fit();

/** The demo always replays the same mission. */
const DEMO_SEED = 2019;
let mission = startMission(DEMO_SEED);
/** Time of the last frame, and seconds of play since the start, the pauses left out: what the scene runs on. */
let frameSeconds = 0;
let playSeconds = 0;
/** The game waits on the menu of the first screen until the first start. */
let pause = PAUSE_START;

const isLooking = (): boolean => document.pointerLockElement === canvas;
/** Set once the pointer has been taken: from then on, a click without it only takes it back. */
let hasLooked = false;
/** Any click or key shows the explorer is active, even when it gives no order. */
const stir = (): void => {
  mission = heedOrder(mission);
};
/** Takes the look, or opens the menu again when the browser refuses a pointer it gave before. */
const takeLook = (): void => {
  // Refused right after Escape until the next try.
  Promise.resolve(canvas.requestPointerLock()).catch(() => {
    if (hasLooked) {
      pause = "open";
    }
  });
};
const choose = (choice: PauseChoice): void => {
  if (choice === "skip") {
    learn({ kind: "skip" });
  } else if (choice === "restart") {
    mission = startMission(DEMO_SEED);
    remote.restart();
    looked = 0;
    openTutorial();
  }
  remote.start();
  pause = "closed";
  takeLook();
};
/** The entries of the menu, by what they do. */
const pauseButtons = new Map(
  [...document.querySelectorAll<HTMLButtonElement>("[data-pause]")].map((button) => {
    const choice = button.dataset.pause as PauseChoice;
    button.addEventListener("click", () => choose(choice));
    return [choice, button] as const;
  }),
);
/** A click on the scene while the menu is open resumes, as its first entry. */
canvas.addEventListener("click", (event) => {
  if (isPaused(pause)) {
    choose("resume");
    return;
  }
  stir();
  if (isLooking()) {
    viewer.click(0, 0);
    return;
  }
  if (!hasLooked) {
    viewer.click((event.clientX / window.innerWidth) * 2 - 1, 1 - (event.clientY / window.innerHeight) * 2);
  }
  takeLook();
});
document.addEventListener("pointerlockchange", () => {
  if (isLooking()) {
    hasLooked = true;
  } else {
    pause = letGo(pause);
  }
});
/** Tab goes back from the Minitel, where Space types a space. */
const BACK_KEYS = new Set(["Space", "Tab"]);
document.addEventListener("pointerdown", () => sound.wake());
document.addEventListener("keydown", (event) => {
  sound.wake();
  if (isPaused(pause)) {
    const choice = choiceOf(pause, isRunning(tutorial), event.code);
    if (choice) {
      event.preventDefault();
      choose(choice);
    } else if (event.code === MUTE_CODE) {
      sound.adjust("mute");
    }
    return;
  }
  stir();
  // AltGr reports Ctrl and Alt together: it types characters, it is no shortcut.
  const shortcut = event.metaKey || (event.ctrlKey && !event.altKey);
  if (!shortcut && viewer.type(event.key, event.code)) {
    event.preventDefault();
    sound.key(focused, event.key, event.code);
  } else if (event.code === MUTE_CODE) {
    sound.adjust("mute");
  } else if (event.code === "Escape") {
    // Often kept by the browser to release the pointer: the menu then opens on that release.
    event.preventDefault();
    pause = letGo(pause);
  } else if (BACK_KEYS.has(event.code)) {
    event.preventDefault();
    viewer.leave();
  } else if (remote.press(event.code, focused === null)) {
    // O and N answer anywhere they reach here; the digits at the seat only, a screen may use them.
    event.preventDefault();
  }
});
/** Letting go of a key puts the stick of the survey drone back on that axis. */
document.addEventListener("keyup", (event) => viewer.release(event.code));
document.addEventListener("pointermove", (event) => {
  if (!isPaused(pause) && (isLooking() || event.pointerType === "touch")) {
    viewer.look(event.movementX, event.movementY);
  }
});

/** Writes a property of the page only when it changes: an equal write still costs the browser a DOM mutation. */
const put = <T, K extends keyof T>(target: T, key: K, value: T[K]): void => {
  if (target[key] !== value) {
    target[key] = value;
  }
};
const readouts = HUD_FIELDS.map((field) => [field, document.querySelector(`[data-hud="${field}"]`)!] as const);
const aim = document.querySelector('[data-hud="aim"]')!;
const ending = document.querySelector<HTMLElement>("#ending")!;
const tutorialBox = document.querySelector<HTMLElement>("#tutorial")!;
const tutorialSteps = tutorialPanel(tutorial).steps.map(() => document.createElement("li"));
document.querySelector('[data-tutorial="steps"]')!.replaceChildren(...tutorialSteps);
const guideBox = document.querySelector<HTMLElement>("#guide")!;
const guideMarks = tutorialSteps.map(() => document.createElement("span"));
document.querySelector('[data-guide="marks"]')!.replaceChildren(...guideMarks);
const guideHeading = document.querySelector('[data-guide="heading"]')!;
const guideAction = document.querySelector('[data-guide="action"]')!;
document.querySelector('[data-guide="skip"]')!.textContent = SKIP_HINT;
/**
 * Paints the tutorial on the visor, or hides it once it is over: the list of the steps on the right, and at the
 * bottom what to do now, with a mark for each step.
 */
const showTutorial = (): void => {
  const panel = tutorialPanel(tutorial);
  put(tutorialBox, "hidden", !panel.shown);
  put(guideBox, "hidden", !panel.shown);
  put(guideHeading, "textContent", panel.heading);
  put(guideAction, "textContent", panel.action);
  panel.steps.forEach(({ label, status }, rank) => {
    put(tutorialSteps[rank], "textContent", label);
    put(tutorialSteps[rank], "className", status);
    put(guideMarks[rank], "className", status);
  });
};
const pauseBox = document.querySelector<HTMLElement>("#pause")!;
const pauseTitle = document.querySelector("[data-pause-title]")!;
const soundLevel = document.querySelector("[data-sound-level]")!;
const muteButton = document.querySelector('[data-sound="mute"]')!;
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sound]")) {
  button.addEventListener("click", () => sound.adjust(button.dataset.sound as SoundKnob));
}
/** Paints the menu as it stands, with only the entries it offers, and the level of the sound. */
const showPause = (): void => {
  const menu = pauseMenu(pause, isRunning(tutorial));
  put(pauseBox, "hidden", !menu.shown);
  put(pauseTitle, "textContent", menu.title);
  const row = soundRow(sound.settings());
  put(soundLevel, "textContent", row.level);
  put(muteButton, "textContent", row.mute);
  for (const { choice, key, label, shown } of menu.entries) {
    const button = pauseButtons.get(choice)!;
    put(button, "hidden", !shown);
    put(button, "textContent", `${key} · ${label}`);
  }
};
/** The mark of a crisis waiting, for whoever plays without sound. */
const alertMark = document.querySelector<HTMLElement>("#alert")!;
/** The last crisis Stéphane looked at, on the Minitel or the Alerts screen: its alarm then quiets down. */
let looked = 0;
const LOOKOUTS: ReadonlySet<string | null> = new Set(["Screen_Minitel", "Screen_Alerts"]);
/** The crisis waiting for an answer as the sound and the mark see it, once the screen in view is taken into account. */
const alertOf = (seen: string | null): Alert | null => {
  const crisis = mission.crises.at(0);
  if (!crisis) {
    return null;
  }
  looked = LOOKOUTS.has(seen) ? Math.max(looked, crisis.id) : looked;
  const { id, kind, secondsLeft } = crisis;
  return { crisis: id, kind, acknowledged: looked >= id, secondsLeft };
};
const showAlert = (alert: Alert | null): void => {
  put(alertMark, "hidden", alert === null);
  const what = alert?.acknowledged ? "Décide au Minitel ou aux Alertes" : "ALERTE · CONSULTE MIRA";
  put(alertMark, "textContent", alert ? `${what} · ${Math.ceil(alert.secondsLeft)} s` : "");
  put(alertMark, "className", alert?.acknowledged === false ? "hud-alert waiting" : "hud-alert");
};
const proposalBox = document.querySelector<HTMLElement>("#proposal")!;
const proposalTexts = (["source", "order", "reason", "effect", "time", "keys"] as const).map(
  (field) => [field, document.querySelector<HTMLElement>(`[data-proposal="${field}"]`)!] as const,
);
const answerButtons = [...document.querySelectorAll<HTMLButtonElement>("[data-proposal-answer]")];
for (const button of answerButtons) {
  button.addEventListener("click", () => remote.answer(button.dataset.proposalAnswer === "yes"));
}
/** What MIRA suggests unasked, remembered while the mission barely moves: the panel and the Minitel speak of it. */
const suggestions = remembered(suggest);
const KEYS_HINT = "O et N sur tout écran sauf le Minitel · 1 et 2 au poste";
const linkLine = document.querySelector<HTMLElement>("[data-link]")!;
/** Paints the order proposed to Stéphane or MIRA's hint, if any, and the state of the link of the QG in the menu. */
const showRemote = (): void => {
  const panel = remote.panel();
  const texts = {
    source: panel.source,
    order: panel.order,
    reason: panel.reason,
    effect: panel.effect.join("\n"),
    time: panel.time,
    keys: panel.answerable ? KEYS_HINT : "",
  };
  put(proposalBox, "hidden", !panel.shown);
  for (const [field, element] of proposalTexts) {
    put(element, "textContent", texts[field]);
    put(element, "hidden", texts[field] === "");
  }
  for (const button of answerButtons) {
    put(button, "hidden", !panel.answerable);
  }
  const link = remote.linkStatus();
  put(linkLine, "hidden", link === null);
  put(linkLine, "textContent", link ?? "");
};
const runs = createRunRecorder(apiUrl(backend, "/api/runs"), browserPost, browserGet);
const recordLine = document.querySelector<HTMLElement>("[data-run-record]")!;
const endingLines = ENDING_FIELDS.map((field) => [field, document.querySelector(`[data-ending="${field}"]`)!] as const);
/** What filled the view on the last frame, to tell the tutorial when it changes. */
let focused: FocusTarget = null;
const frame = (milliseconds: number): void => {
  const seconds = milliseconds / 1000;
  const played = isPaused(pause) ? 0 : seconds - frameSeconds;
  frameSeconds = seconds;
  playSeconds += played;
  remote.run(playSeconds);
  const elapsed = isRunning(tutorial) ? 0 : played;
  mission = runVigilance(mission, elapsed);
  mission = runCountdown(mission, elapsed);
  mission = flySurvey(mission, elapsed, viewer.sight);
  mission = playThrough(mission, elapsed * MISSION_MINUTES_PER_SECOND);
  // MIRA stays quiet while she leads the visit.
  remote.advise(isRunning(tutorial) ? [] : suggestions(mission));
  const view = viewer.render(playSeconds, mission);
  const alert = alertOf(view.focused);
  showAlert(alert);
  sound.hear(playSeconds, mission, view, { paused: isPaused(pause), proposal: remote.panel().shown, alert });
  if (!isPaused(pause) && view.focused !== focused) {
    focused = view.focused;
    learn({ kind: "view", view: focused });
    // Back on the Minitel, MIRA says at once what to do now.
    if (focused === "Screen_Minitel" && !isRunning(tutorial)) {
      say(nowLines(suggestions(mission)));
    }
  }
  document.body.style.setProperty("--glitch", view.glitch.toFixed(3));
  document.body.classList.toggle("focused", view.focused !== null);
  put(aim, "textContent", view.aim);
  const texts = hudReadouts(mission);
  for (const [field, element] of readouts) {
    put(element, "textContent", texts[field]);
  }
  showTutorial();
  showPause();
  showRemote();
  // The menu takes the middle of the visor: the end screen comes back once it is closed.
  put(ending, "hidden", mission.outcome === "running" || isPaused(pause));
  const endTexts = endingTexts(mission);
  for (const [field, element] of endingLines) {
    put(element, "textContent", endTexts[field]);
  }
  runs.observe(mission);
  put(recordLine, "textContent", runs.best());
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
