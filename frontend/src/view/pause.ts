import type { SoundSettings } from "../audio/settings";

/**
 * The menu over the game: open on the first screen, until the first start, then each time the look is let go.
 * While it is open, the game stands still.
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

/** The menu for a state, with the skip of the visit only while it runs. Before the start, only the start. */
export function pauseMenu(pause: Pause, tutorialRunning: boolean): PauseMenu {
  const started = pause !== "start";
  return {
    shown: isPaused(pause),
    title: started ? "Pause" : "Raid Dune 7",
    entries: [
      { choice: "resume", key: "1", label: started ? "Reprendre" : "Commencer", shown: true },
      { choice: "skip", key: "2", label: "Passer la visite", shown: started && tutorialRunning },
      { choice: "day", key: "3", label: "Recommencer le jour", shown: started },
      { choice: "raid", key: "4", label: "Recommencer le raid", shown: started },
    ],
  };
}

/** The digit of a key by its `KeyboardEvent.code`, on the top row or the keypad, whatever the layout types. */
export function digitOf(code: string): string {
  return code.startsWith("Digit") || code.startsWith("Numpad") ? code.slice(-1) : "";
}

/** What a key picks in the menu, by its `KeyboardEvent.code`: nothing while it is closed, or for another key. */
export function choiceOf(pause: Pause, tutorialRunning: boolean, code: string): PauseChoice | null {
  if (!isPaused(pause)) {
    return null;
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
