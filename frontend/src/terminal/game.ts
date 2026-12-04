import { type Checkpoint, dawnOf, raidStart, restart } from "../game/checkpoint";
import { applyCommand, type Command } from "../game/commands";
import { runCountdown } from "../game/decisions";
import { remembered } from "../game/projection";
import { MACHINE_IDS, type MachineId, MISSION_MINUTES_PER_SECOND, type MissionState } from "../game/state";
import { flySurvey, type StickOrder } from "../game/survey";
import { atDusk, nextDay, tick } from "../game/tick";
import { heedOrder, runVigilance } from "../game/vigilance";
import { type Conversation, hush, pressKey, speak, startConversation, tick as tickConversation } from "../mira/conversation";
import { crisisAnswer, nowLines } from "../mira/reply";
import { suggest } from "../mira/suggestions";
import { bindControl, CONTROLS, type ControlSpec } from "../scene/controlLayout";
import { nextVision, type Vision } from "../scene/crt";
import { DOCKS, type Motion, stepMotion } from "../scene/routes";
import { SCREEN_PAGES } from "../scene/screens";
import { type EndingChoice, endingEntries } from "../view/ending";
import type { FocusTarget } from "../view/focus";
import { type CameraId, canSteer } from "../view/feed";
import { type Bearing, type Fixes, machineBearings, trackFixes } from "../view/mapFixes";
import {
  dawnBreaks,
  DAYLIGHT,
  daybreak,
  holdsGame,
  type Nightfall,
  nightfall,
  pressNightfall,
  runNightfall,
} from "../view/nightfall";
import { pauseMenu } from "../view/pause";
import { type PilotMenu, pilotAction } from "../view/pilot";
import { MAP_START, type MapView } from "../view/mapShapes";
import { mapAction } from "../view/mapKeys";
import {
  advance,
  allows,
  HELD_BACK,
  isRunning,
  openingLines,
  pass,
  type Tutorial,
  TUTORIAL_START,
  type TutorialSignal,
  VISIT_MINUTES_PER_SECOND,
} from "../view/tutorial";

export const DEMO_SEED = 2019;
const STEP_SECONDS = 0.25;

export type Result = { readonly ok: true; readonly text: string } | { readonly ok: false; readonly error: string };

export function controlId(plate: string): string {
  return plate.normalize("NFD").replace(/[̀-ͯ]/g, "").replaceAll(" ", "").toLowerCase();
}

export function controlOf(id: string): ControlSpec | undefined {
  return CONTROLS.find((control) => controlId(control.plate) === id);
}

function keyCode(key: string): string {
  return /^\d$/.test(key) ? `Digit${key}` : `Key${key.toUpperCase()}`;
}

function docked(): Record<MachineId, Motion> {
  return Object.fromEntries(MACHINE_IDS.map((id) => [id, { ...DOCKS[id], travelled: 0 }])) as Record<MachineId, Motion>;
}

const NEUTRAL_STICK: StickOrder = { thrust: 0, strafe: 0, climb: 0, yaw: 0 };
const TURN = Math.PI / 4;
export const STICK_SECONDS = 1;

export const STICKS: Readonly<Record<string, StickOrder>> = {
  avant: { ...NEUTRAL_STICK, thrust: 1 },
  arriere: { ...NEUTRAL_STICK, thrust: -1 },
  gauche: { ...NEUTRAL_STICK, strafe: -1 },
  droite: { ...NEUTRAL_STICK, strafe: 1 },
  monter: { ...NEUTRAL_STICK, climb: 1 },
  descendre: { ...NEUTRAL_STICK, climb: -1 },
  virer_gauche: { ...NEUTRAL_STICK, yaw: -TURN },
  virer_droite: { ...NEUTRAL_STICK, yaw: TURN },
};

export class Game {
  mission: MissionState;
  tutorial: Tutorial = TUTORIAL_START;
  conversation: Conversation = startConversation(SCREEN_PAGES.Screen_Minitel.lines);
  focused: FocusTarget = "Screen_Minitel";
  evening: Nightfall = DAYLIGHT;
  paused = false;
  seconds = 0;
  camera: CameraId = "mast";
  vision: Vision = "JOUR";
  menu: PilotMenu = null;
  mapView: MapView = MAP_START;
  link: string | null = null;
  fixes: Fixes;
  speeds: Readonly<Record<MachineId, number>> = { mule: 0, scout: 0, drone1: 0, drone2: 0 };
  private checkpoint: Checkpoint;
  private motions = docked();
  private readonly suggestions = remembered(suggest);

  constructor(private readonly seed = DEMO_SEED) {
    this.checkpoint = raidStart(seed);
    this.mission = this.checkpoint.dawn;
    this.fixes = this.track(null);
    this.say(openingLines(this.mission));
  }

  run(seconds: number): void {
    while (this.seconds < seconds) {
      const played = Math.min(STEP_SECONDS, seconds - this.seconds);
      this.seconds += played;
      if (!this.paused) {
        this.play(played);
      }
    }
  }

  view(target: FocusTarget): void {
    this.focused = target;
    this.learn({ kind: "view", view: target });
    if (target === "Screen_Minitel" && !isRunning(this.tutorial)) {
      this.say(nowLines(this.suggestions(this.mission)));
    }
  }

  work(id: string): Result {
    const control = controlOf(id);
    if (!control) {
      return { ok: false, error: `Pas de commande « ${id} »` };
    }
    const binding = bindControl(control.target, this.mission);
    this.stir();
    return this.order(binding.order, `${binding.name} : ${binding.action}`);
  }

  choose(option: number): Result {
    const answer = crisisAnswer(String(option), this.mission);
    if (!answer) {
      return { ok: false, error: "Aucune décision à prendre avec ce choix" };
    }
    this.stir();
    return this.order({ type: "choose", ...answer }, `Choix ${option} retenu`);
  }

  send(text: string): void {
    this.stir();
    for (const key of [...text]) {
      this.conversation = pressKey(this.conversation, key, this.seconds, this.mission);
    }
    this.conversation = pressKey(this.conversation, "Enter", this.seconds, this.mission);
    this.learn({ kind: "message", text });
    const answer = crisisAnswer(text, this.mission);
    if (answer) {
      this.dispatch({ type: "choose", ...answer });
    }
  }

  pickCamera(camera: CameraId): void {
    this.camera = camera;
  }

  switchVision(): void {
    this.vision = nextVision(this.vision);
  }

  steer(direction: string): Result {
    if (!canSteer(this.mission, this.camera)) {
      return { ok: false, error: "Le pilotage se fait depuis la caméra du drone en vol" };
    }
    if (this.mission.crises.length > 0) {
      return { ok: false, error: "Le drone reste figé tant qu'une crise attend votre choix : /alertes" };
    }
    const stick = STICKS[direction];
    if (!stick) {
      return { ok: false, error: `Manche : ${Object.keys(STICKS).join(", ")}` };
    }
    this.stir();
    const held = this.order({ type: "steer", ...stick }, `Drone : ${direction.replace("_", " ")} pendant ${STICK_SECONDS} s`);
    if (held.ok) {
      this.run(this.seconds + STICK_SECONDS);
      this.dispatch({ type: "steer", ...NEUTRAL_STICK });
    }
    return held;
  }

  pilot(key: string): Result {
    if (!canSteer(this.mission, this.camera)) {
      return { ok: false, error: "Le pilotage se fait depuis la caméra du drone en vol" };
    }
    if (key.toLowerCase() === "p") {
      this.stir();
      return this.order({ type: "photo" }, "Photo prise");
    }
    const action = pilotAction(this.menu, keyCode(key), this.mission);
    if (!action) {
      return { ok: false, error: `Touche « ${key} » inconnue du pilote` };
    }
    this.stir();
    if (action.kind === "menu") {
      this.menu = action.menu;
      return { ok: true, text: "Choisissez dans la liste" };
    }
    this.menu = null;
    return this.order({ type: "autopilot", autopilot: action.autopilot }, action.autopilot ? "Ordre donné au drone" : "Drone à l'arrêt");
  }

  mapKey(key: string): Result {
    const code = key === "entree" ? "Enter" : keyCode(key);
    const action = mapAction(this.mapView, code, this.mission);
    if (!action) {
      return { ok: false, error: `Touche « ${key} » inconnue de la carte` };
    }
    this.mapView = action.view;
    if (!action.command) {
      return { ok: true, text: "Carte mise à jour" };
    }
    this.stir();
    return this.order(action.command, "La mule part explorer le site");
  }

  bearingOf(id: MachineId): Bearing {
    return machineBearings(this.mission, (machine) => this.motions[machine])[id];
  }

  skip(): void {
    this.conversation = hush(this.conversation, this.seconds);
    this.learn({ kind: "skip" });
  }

  menuChoice(key: string): Result {
    const entry = pauseMenu("open", isRunning(this.tutorial)).entries.find((item) => item.shown && item.key === key);
    if (!entry) {
      return { ok: false, error: `Pas de choix ${key} dans le menu` };
    }
    this.paused = false;
    if (entry.choice === "skip") {
      this.skip();
    } else if (entry.choice !== "resume") {
      this.startAgain(entry.choice);
    }
    return { ok: true, text: entry.label };
  }

  endingChoice(key: string): Result {
    const entry = endingEntries(this.mission).find((item) => item.key === key);
    if (!entry) {
      return { ok: false, error: `Pas de choix ${key} en fin de partie` };
    }
    this.startAgain(entry.choice);
    return { ok: true, text: entry.label };
  }

  moveOn(): void {
    const next = pressNightfall(this.evening);
    if (dawnBreaks(this.evening, next)) {
      this.mission = nextDay(this.mission);
      this.checkpoint = dawnOf(this.checkpoint, this.mission);
    }
    this.evening = next;
  }

  startAgain(choice: EndingChoice): void {
    if (choice === "day") {
      ({ checkpoint: this.checkpoint, mission: this.mission } = restart(this.checkpoint));
    } else {
      this.checkpoint = raidStart(this.seed);
      this.mission = this.checkpoint.dawn;
      this.tutorial = TUTORIAL_START;
      this.focused = "Screen_Minitel";
      this.say(openingLines(this.mission));
    }
    this.motions = docked();
    this.evening = daybreak(this.mission);
  }

  private play(played: number): void {
    this.evening = runNightfall(this.evening, played);
    const held = holdsGame(this.evening);
    const elapsed = isRunning(this.tutorial) || held ? 0 : played;
    this.mission = runVigilance(this.mission, elapsed);
    this.mission = runCountdown(this.mission, elapsed);
    this.mission = flySurvey(this.mission, this.focused === "Screen_Drone" ? played : elapsed);
    const minutes = isRunning(this.tutorial) ? played * VISIT_MINUTES_PER_SECOND : elapsed * MISSION_MINUTES_PER_SECOND;
    this.mission = tick(this.mission, minutes);
    if (!held && atDusk(this.mission) && this.mission.crises.length === 0) {
      this.evening = nightfall(this.checkpoint.dawn, this.mission);
    }
    this.tutorial = pass(this.tutorial, played, this.focused);
    this.conversation = tickConversation(this.conversation, this.seconds);
    const before = machineBearings(this.mission, (id) => this.motions[id]);
    this.motions = Object.fromEntries(
      MACHINE_IDS.map((id) => [id, stepMotion(this.motions[id], id, this.mission, elapsed)]),
    ) as Record<MachineId, Motion>;
    const after = machineBearings(this.mission, (id) => this.motions[id]);
    this.speeds = Object.fromEntries(
      MACHINE_IDS.map((id) => [id, Math.hypot(after[id].x - before[id].x, after[id].z - before[id].z) / played]),
    ) as Record<MachineId, number>;
    this.fixes = trackFixes(this.fixes, this.mission, after);
  }

  private track(previous: Fixes | null): Fixes {
    return trackFixes(previous, this.mission, machineBearings(this.mission, (id) => this.motions[id]));
  }

  private stir(): void {
    this.mission = heedOrder(this.mission);
  }

  private order(command: Command, text: string): Result {
    if (!allows(this.tutorial, command)) {
      return { ok: false, error: HELD_BACK };
    }
    this.dispatch(command);
    return { ok: true, text };
  }

  private dispatch(command: Command): void {
    this.mission = applyCommand(this.mission, command);
    this.learn({ kind: "order", command });
  }

  private learn(signal: TutorialSignal): void {
    const { tutorial, lines } = advance(this.tutorial, signal, this.mission);
    this.tutorial = tutorial;
    if (lines.length > 0) {
      this.say(lines);
    }
  }

  private say(lines: readonly string[]): void {
    this.conversation = speak(this.conversation, lines, this.seconds);
  }
}
