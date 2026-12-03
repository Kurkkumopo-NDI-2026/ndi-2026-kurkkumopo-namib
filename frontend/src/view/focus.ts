import { type ScreenName } from "../scene/screens";

/** What fills the view: a monitor, or `null` for the seat of the command post. */
export type FocusTarget = ScreenName | null;

/** A move of the view from one target to another, hidden behind a bank of fog. */
export interface FocusState {
  readonly from: FocusTarget;
  readonly to: FocusTarget;
  /** When the move started, in seconds. */
  readonly since: number;
}

export const SEATED: FocusState = { from: null, to: null, since: -Infinity };

/** Seconds for the fog to close in, then to clear. The view changes while it is thickest. */
const FOG_IN = 0.4;
const FOG_OUT = 0.6;

function ease(value: number): number {
  return value * value * (3 - 2 * value);
}

/** True once the fog of the last move has cleared. */
export function isSettled(state: FocusState, now: number): boolean {
  return now - state.since >= FOG_IN + FOG_OUT;
}

/** Starts a move to a new target. Ignored while a move is under way, or when already there. */
export function moveFocus(state: FocusState, to: FocusTarget, now: number): FocusState {
  if (!isSettled(state, now) || to === state.to) {
    return state;
  }
  return { from: state.to, to, since: now };
}

/** What the view shows right now: the old target until the fog is thickest, the new one after. */
export function shownTarget(state: FocusState, now: number): FocusTarget {
  return now - state.since < FOG_IN ? state.from : state.to;
}

/** Thickness of the fog, from 0 (clear) to 1 (nothing else visible). */
export function fogAmount(state: FocusState, now: number): number {
  const elapsed = now - state.since;
  if (elapsed < 0 || isSettled(state, now)) {
    return 0;
  }
  return elapsed < FOG_IN ? ease(elapsed / FOG_IN) : ease(1 - (elapsed - FOG_IN) / FOG_OUT);
}
