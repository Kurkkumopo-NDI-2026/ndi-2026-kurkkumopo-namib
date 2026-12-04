import "./style.css";
import { WebGLRenderer } from "three";
import { GLTFLoader } from "three/examples/jsm/loaders/GLTFLoader.js";
import type { Alert } from "./audio/cues";
import { createSound, MUTE_CODE } from "./audio/engine";
import { browserContext } from "./audio/player";
import { browserStore, type SoundKnob } from "./audio/settings";
import { dawnOf, raidStart, restart } from "./game/checkpoint";
import { applyCommand, type Command } from "./game/commands";
import { runCountdown } from "./game/decisions";
import { remembered } from "./game/projection";
import { MISSION_MINUTES_PER_SECOND, startMission } from "./game/state";
import { flySurvey } from "./game/survey";
import { atDusk, nextDay, tick } from "./game/tick";
import { heedOrder, runVigilance } from "./game/vigilance";
import { BROWSER_WIRES, createRemote } from "./mira/remote";
import { crisisAnswer, nowLines } from "./mira/reply";
import { suggest } from "./mira/suggestions";
import { apiUrl, browserPost } from "./report/api";
import { installErrorReporting } from "./report/errors";
import { browserGet, createRunRecorder } from "./report/runs";
import { MODEL_NAMES, modelUrl } from "./scene/assets";
import {
  ENDING_FIELDS,
  type EndingChoice,
  endingChoiceOf,
  endingEntries,
  endingRecap,
  endingTexts,
} from "./view/ending";
import type { FocusTarget } from "./view/focus";
import { guideLines, objectiveGuide } from "./view/guide";
import { HUD_FIELDS, hudReadouts } from "./view/hud";
import {
  DAYLIGHT,
  dawnBreaks,
  daybreak,
  holdsGame,
  nightfall,
  type NightfallView,
  nightfallView,
  pressNightfall,
  runNightfall,
} from "./view/nightfall";
import { choiceOf, isPaused, isStart, letGo, PAUSE_START, type PauseChoice, pauseMenu, soundRow } from "./view/pause";
import {
  advance,
  allows,
  HELD_BACK,
  isRunning,
  nudge,
  openingLines,
  pass,
  type Progress,
  TUTORIAL_START,
  type TutorialSignal,
  VISIT_MINUTES_PER_SECOND,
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
  if (!allows(tutorial, command)) {
    heldBackUntil = playSeconds + HELD_BACK_SECONDS;
    return;
  }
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

/** The demo always replays the same mission. */
const DEMO_SEED = 2019;
let mission = startMission(DEMO_SEED);
/** The game opens on the Minitel, where MIRA leads the tutorial. The mission waits for it to end. */
let tutorial = TUTORIAL_START;
/** Seconds the visor says that an order waits for the end of the visit, and until when it says so. */
const HELD_BACK_SECONDS = 3;
let heldBackUntil = -Infinity;
/** What filled the view on the last frame, to tell the tutorial when it changes. */
let focused: FocusTarget = "Screen_Minitel";
/** Opens the tutorial on the Minitel, where MIRA starts it. */
const openTutorial = (): void => {
  tutorial = TUTORIAL_START;
  heldBackUntil = -Infinity;
  focused = "Screen_Minitel";
  viewer.focusOn("Screen_Minitel");
  say(openingLines(mission));
};
/** Keeps where the tutorial stands, and lets MIRA say what she has to. */
const guide = ({ tutorial: next, lines }: Progress): void => {
  tutorial = next;
  if (lines.length > 0) {
    say(lines);
  }
};
const learn = (signal: TutorialSignal): void => guide(advance(tutorial, signal, mission));
openTutorial();

const fit = (): void => viewer.resize(window.innerWidth, window.innerHeight);
window.addEventListener("resize", fit);
fit();

/** The dawn a lost day starts again from, and the days played again so far: page state, out of the mission. */
let checkpoint = raidStart(DEMO_SEED);
/**
 * The black screen between two days, or the title that opens one. Its phase tells when a day ends, the picture
 * fades, MIRA types her recap and the new day starts.
 */
let evening = DAYLIGHT;
/** Time of the last frame, and seconds of play since the start, the pauses left out: what the scene runs on. */
let frameSeconds = 0;
let playSeconds = 0;
/** Seconds of play the evening did not hold: the time MIRA's proposals run on. */
let gameSeconds = 0;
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
/** Plays the day under way again from its dawn, or the raid from its start with its tutorial, after the title. */
const startAgain = (choice: EndingChoice): void => {
  if (choice === "day") {
    ({ checkpoint, mission } = restart(checkpoint));
  } else {
    checkpoint = raidStart(DEMO_SEED);
    mission = checkpoint.dawn;
    openTutorial();
  }
  remote.restart();
  // The crises of the day played again are new: their alarms sound until looked at.
  looked = mission.crisesOpened;
  evening = daybreak(mission);
};
const choose = (choice: PauseChoice): void => {
  if (choice === "skip") {
    // A skip cuts MIRA short rather than waiting for her to finish the step she was telling.
    viewer.hush();
    learn({ kind: "skip" });
  } else if (choice === "day" || choice === "raid") {
    startAgain(choice);
  } else if (pause === "start") {
    evening = daybreak(mission);
  }
  remote.start();
  pause = "closed";
  takeLook();
};
/** The end screen picks a new start, and the look is taken back for it. */
const chooseEnding = (choice: EndingChoice): void => {
  startAgain(choice);
  takeLook();
};
/** A key or click on the black screen of the evening: the night goes by once the explorer moves on to the new day. */
const moveOn = (): void => {
  const next = pressNightfall(evening);
  if (dawnBreaks(evening, next)) {
    mission = nextDay(mission);
    checkpoint = dawnOf(checkpoint, mission);
  }
  evening = next;
};
/** The entries of the menu, by what they do. */
const pauseButtons = new Map(
  [...document.querySelectorAll<HTMLButtonElement>("[data-pause]")].map((button) => {
    const choice = button.dataset.pause as PauseChoice;
    button.addEventListener("click", () => choose(choice));
    return [choice, button] as const;
  }),
);
/** The entries of the end screen, by what they do. */
const endingButtons = new Map(
  [...document.querySelectorAll<HTMLButtonElement>("[data-ending-choice]")].map((button) => {
    const choice = button.dataset.endingChoice as EndingChoice;
    button.addEventListener("click", () => chooseEnding(choice));
    return [choice, button] as const;
  }),
);
const isOver = (): boolean => mission.outcome !== "running";
/**
 * A click on the scene while the menu is open resumes, as its first entry. On the black screen of the evening it
 * moves on; on the end screen, only its buttons answer.
 */
canvas.addEventListener("click", (event) => {
  if (isPaused(pause)) {
    choose("resume");
    return;
  }
  if (holdsGame(evening)) {
    moveOn();
    return;
  }
  if (isOver()) {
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
  } else if (!isOver()) {
    pause = letGo(pause);
  }
});
/** Tab goes back from the Minitel, where Space types a space. */
const BACK_KEYS = new Set(["Space", "Tab"]);
document.addEventListener("pointerdown", () => sound.wake());
/**
 * A key on what covers the cockpit: the menu, the end screen, or the black screen of the evening, which takes every
 * key but Escape, kept to pause it as any moment of the game, and M, which mutes the sound everywhere. True when the
 * key picked, muted or moved on something.
 */
const coverKey = (code: string): boolean => {
  if (code === MUTE_CODE) {
    sound.adjust("mute");
    return true;
  }
  if (isPaused(pause)) {
    const choice = choiceOf(pause, isRunning(tutorial), code);
    if (choice) {
      choose(choice);
    }
    return choice !== null;
  }
  if (isOver()) {
    const ended = endingChoiceOf(mission, code);
    if (ended) {
      chooseEnding(ended);
    }
    return ended !== null;
  }
  if (code === "Escape") {
    pause = letGo(pause);
  } else {
    moveOn();
  }
  return true;
};
document.addEventListener("keydown", (event) => {
  sound.wake();
  if (isPaused(pause) || isOver() || holdsGame(evening)) {
    if (coverKey(event.code)) {
      event.preventDefault();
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
const nudgeLine = document.querySelector<HTMLElement>("#nudge")!;
const guideBox = document.querySelector<HTMLElement>("#guide")!;
const pauseBox = document.querySelector<HTMLElement>("#pause")!;
const startBox = document.querySelector<HTMLElement>("#start")!;
const pauseTitle = document.querySelector("[data-pause-title]")!;
const soundLevel = document.querySelector("[data-sound-level]")!;
const muteButton = document.querySelector('[data-sound="mute"]')!;
for (const button of document.querySelectorAll<HTMLButtonElement>("[data-sound]")) {
  button.addEventListener("click", () => sound.adjust(button.dataset.sound as SoundKnob));
}
/** Paints the menu as it stands, with only the entries it offers, and the level of the sound. */
const showPause = (): void => {
  const menu = pauseMenu(pause, isRunning(tutorial));
  put(startBox, "hidden", !isStart(pause));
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
const endingRecapBox = document.querySelector('[data-ending="recap"]')!;
/**
 * Paints the end screen once the mission is over, with its entries, the cursor freed for them. The menu no longer
 * opens then: the end screen offers what comes next.
 */
const showEnding = (): void => {
  ending.hidden = !isOver();
  ending.classList.toggle("won", mission.outcome === "won");
  const texts = endingTexts(mission);
  for (const [field, element] of endingLines) {
    element.textContent = texts[field];
  }
  endingRecapBox.textContent = endingRecap(mission, checkpoint.restarts).join("\n");
  const entries = endingEntries(mission);
  for (const [choice, button] of endingButtons) {
    const entry = entries.find((item) => item.choice === choice);
    button.hidden = entry === undefined;
    button.textContent = entry ? `${entry.key} · ${entry.label}` : "";
  }
  if (isOver() && isLooking()) {
    document.exitPointerLock();
  }
};
const nightBox = document.querySelector<HTMLElement>("#nightfall")!;
const nightTitle = document.querySelector('[data-nightfall="title"]')!;
const nightLines = document.querySelector('[data-nightfall="lines"]')!;
const nightPrompt = document.querySelector('[data-nightfall="prompt"]')!;
/** Paints the black screen as the sequence stands, hidden while the menu is open. */
const showNightfall = (view: NightfallView): void => {
  nightBox.hidden = !view.shown || isPaused(pause);
  nightBox.style.setProperty("--black", view.black.toFixed(3));
  nightTitle.textContent = view.title.join("\n");
  nightLines.textContent = view.lines.join("\n");
  nightPrompt.textContent = view.prompt;
};
const frame = (milliseconds: number): void => {
  const seconds = milliseconds / 1000;
  const played = isPaused(pause) ? 0 : seconds - frameSeconds;
  frameSeconds = seconds;
  playSeconds += played;
  evening = runNightfall(evening, played);
  const held = holdsGame(evening);
  // MIRA's proposals wait with the mission while the evening holds it.
  gameSeconds += held ? 0 : played;
  remote.run(gameSeconds);
  const elapsed = isRunning(tutorial) || held ? 0 : played;
  mission = runVigilance(mission, elapsed);
  mission = runCountdown(mission, elapsed);
  // During the visit, the survey drone flies only while its feed is in view, so that the player sees his stick work.
  mission = flySurvey(mission, focused === "Screen_Drone" ? played : elapsed, viewer.sight);
  // During the visit the clock runs like a real one, so that nothing happens to the camp while MIRA explains it.
  mission = tick(mission, isRunning(tutorial) ? played * VISIT_MINUTES_PER_SECOND : elapsed * MISSION_MINUTES_PER_SECOND);
  // MIRA stays quiet while she leads the visit, and while the evening holds the game.
  remote.advise(isRunning(tutorial) || held ? [] : suggestions(mission));
  // A crisis open at dusk is answered first: its countdown runs, the clock already stopped.
  if (!held && atDusk(mission) && mission.crises.length === 0) {
    evening = nightfall(checkpoint.dawn, mission);
  }
  const view = viewer.render(playSeconds, mission);
  const alert = alertOf(view.focused);
  showAlert(alert);
  const night = nightfallView(evening);
  sound.hear(playSeconds, mission, view, {
    paused: isPaused(pause),
    proposal: remote.panel().shown,
    alert,
    // The title that opens the raid or a day played again is no evening: no dusk, no dawn, no hush.
    evening: evening.evening ? evening.phase : "day",
    recapTyped: night.typed,
  });
  if (!isPaused(pause) && view.focused !== focused) {
    focused = view.focused;
    learn({ kind: "view", view: focused });
    // Back on the Minitel, MIRA says at once what to do now.
    if (focused === "Screen_Minitel" && !isRunning(tutorial)) {
      say(nowLines(suggestions(mission)));
    }
  }
  tutorial = pass(tutorial, played, focused);
  document.body.style.setProperty("--glitch", view.glitch.toFixed(3));
  document.body.classList.toggle("focused", view.focused !== null);
  put(aim, "textContent", view.aim);
  const texts = hudReadouts(mission);
  for (const [field, element] of readouts) {
    put(element, "textContent", texts[field]);
  }
  // The objective of the day and its step to do now, kept quiet while MIRA leads the visit and once it is all over.
  const guided = isRunning(tutorial) || isOver() ? "" : guideLines(objectiveGuide(mission)).join("\n");
  put(guideBox, "textContent", guided);
  const waiting = playSeconds < heldBackUntil && isRunning(tutorial) ? HELD_BACK : nudge(tutorial);
  put(nudgeLine, "textContent", waiting);
  put(nudgeLine, "hidden", waiting === "");
  showPause();
  showRemote();
  showEnding();
  showNightfall(night);
  runs.observe(mission);
  put(recordLine, "textContent", runs.best());
  requestAnimationFrame(frame);
};
requestAnimationFrame(frame);
