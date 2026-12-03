import { type ScreenName } from "../scene/screens";

/** What fills the view: a monitor, or `null` for the seat of the command post. */
export type FocusTarget = ScreenName | null;

/** A move of the view from one target to another, hidden behind a burst of glitch. */
export interface FocusState {
  readonly from: FocusTarget;
  readonly to: FocusTarget;
  /** When the move started, in seconds. */
  readonly since: number;
}

export const SEATED: FocusState = { from: null, to: null, since: -Infinity };

/** Seconds for the picture to break up, then to settle. The view changes while it is at its worst. */
const GLITCH_IN = 0.12;
const GLITCH_OUT = 0.18;

function ease(value: number): number {
  return value * value * (3 - 2 * value);
}

/** True once the picture has settled after the last move. */
export function isSettled(state: FocusState, now: number): boolean {
  return now - state.since >= GLITCH_IN + GLITCH_OUT;
}

/** Starts a move to a new target. Ignored while a move is under way, or when already there. */
export function moveFocus(state: FocusState, to: FocusTarget, now: number): FocusState {
  if (!isSettled(state, now) || to === state.to) {
    return state;
  }
  return { from: state.to, to, since: now };
}

/** What the view shows right now: the old target until the glitch is at its worst, the new one after. */
export function shownTarget(state: FocusState, now: number): FocusTarget {
  return now - state.since < GLITCH_IN ? state.from : state.to;
}

/** How broken the picture is, from 0 (intact) to 1 (signal lost). */
export function glitchAmount(state: FocusState, now: number): number {
  const elapsed = now - state.since;
  if (elapsed < 0 || isSettled(state, now)) {
    return 0;
  }
  return elapsed < GLITCH_IN ? ease(elapsed / GLITCH_IN) : ease(1 - (elapsed - GLITCH_IN) / GLITCH_OUT);
}
