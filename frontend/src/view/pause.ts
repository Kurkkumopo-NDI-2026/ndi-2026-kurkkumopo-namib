import type { SoundSettings } from "../audio/settings";

/**
 * What holds the game: the black first screen, until the first start, then the menu each time the look is let go.
 */
export type Pause = "start" | "open" | "closed";

export const PAUSE_START: Pause = "start";

/** What an entry of the menu does: play the day under way again from its dawn, or the whole raid from the start. */
export type PauseChoice = "resume" | "skip" | "day" | "raid";

export interface PauseEntry {
  readonly choice: PauseChoice;
  /** The digit that picks it. */
  readonly key: string;
  readonly label: string;
  readonly shown: boolean;
}

/** What the menu shows. */
export interface PauseMenu {
  readonly shown: boolean;
  readonly title: string;
  readonly entries: readonly PauseEntry[];
}

/** True while the menu is open and the game waits. */
export function isPaused(pause: Pause): boolean {
  return pause !== "closed";
}

/** The menu once the look is let go: a game under way pauses, the first screen stays as it is. */
export function letGo(pause: Pause): Pause {
  return pause === "closed" ? "open" : pause;
}

/** True on the first screen: black, with one line that asks for a click. */
export function isStart(pause: Pause): boolean {
  return pause === "start";
}

/** The menu for a state, with the skip of the visit only while it runs. The first screen has no menu. */
export function pauseMenu(pause: Pause, tutorialRunning: boolean): PauseMenu {
  return {
    shown: pause === "open",
    title: "Pause",
    entries: [
      { choice: "resume", key: "1", label: "Reprendre", shown: true },
      { choice: "skip", key: "2", label: "Passer la visite", shown: tutorialRunning },
      { choice: "day", key: "3", label: "Recommencer le jour", shown: true },
      { choice: "raid", key: "4", label: "Recommencer le raid", shown: true },
    ],
  };
}

/** Keys that start the simulation from the first screen, besides a click. */
const START_CODES: readonly string[] = ["Enter", "NumpadEnter", "Space"];

/** The digit of a key by its `KeyboardEvent.code`, on the top row or the keypad, whatever the layout types. */
export function digitOf(code: string): string {
  return code.startsWith("Digit") || code.startsWith("Numpad") ? code.slice(-1) : "";
}

/**
 * What a key picks, by its `KeyboardEvent.code`: on the first screen, Enter or Space starts; in the menu, the digit
 * of an entry shown. Nothing while it is closed, or for another key.
 */
export function choiceOf(pause: Pause, tutorialRunning: boolean, code: string): PauseChoice | null {
  if (!isPaused(pause)) {
    return null;
  }
  if (isStart(pause)) {
    return START_CODES.includes(code) ? "resume" : null;
  }
  const digit = digitOf(code);
  const entry = pauseMenu(pause, tutorialRunning).entries.find(({ key, shown }) => shown && key === digit);
  return entry?.choice ?? null;
}

/** The row of the sound in the menu: its level, and what the mute key does now. */
export function soundRow({ volume, muted }: SoundSettings): { readonly level: string; readonly mute: string } {
  return {
    level: muted ? "Son : coupé" : `Son : ${Math.round(volume * 100)} %`,
    mute: muted ? "M · Remettre" : "M · Couper",
  };
}
