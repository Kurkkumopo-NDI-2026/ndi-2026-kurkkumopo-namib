import type { MissionState } from "./state";

/** Crises remembered to judge how promptly the explorer reacts: the last three. */
export const REACTIONS_KEPT = 3;

/** Notes how long a crisis took to close, out of the seconds there were, keeping the last few. */
export function noteReaction(state: MissionState, seconds: number, allowed: number): MissionState {
  const reactions = [...state.vigilance.reactions, { seconds, allowed }].slice(-REACTIONS_KEPT);
  return { ...state, vigilance: { ...state.vigilance, reactions } };
}

/** Any order from the cockpit shows the explorer is active: his idle time starts again from zero. */
export function heedOrder(state: MissionState): MissionState {
  if (state.vigilance.idleSeconds === 0) {
    return state;
  }
  return { ...state, vigilance: { ...state.vigilance, idleSeconds: 0 } };
}

/** Runs the idle time of the explorer by real seconds, crises included, until the mission is over. */
export function runVigilance(state: MissionState, seconds: number): MissionState {
  if (state.outcome !== "running" || seconds <= 0) {
    return state;
  }
  const idleSeconds = state.vigilance.idleSeconds + seconds;
  return { ...state, vigilance: { ...state.vigilance, idleSeconds } };
}
