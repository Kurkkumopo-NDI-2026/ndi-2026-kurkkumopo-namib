import type { Suggestion } from "./suggestions";
import type { ToolCommand } from "./tools";

/**
 * When MIRA speaks up about the suggestions: each situation once, for as long as it lasts, a vital one at once, the
 * others spaced out so that Stéphane is never flooded, and never an order that undoes one she gave a minute ago.
 */

/** What MIRA remembers of what she said, in seconds of play. */
export interface Voice {
  /** Ids of the suggestions said, with the last time each was still true. */
  readonly heard: Readonly<Record<string, number>>;
  /** When she last brought up something that was not vital, and something only useful. */
  readonly lastSaid: number;
  readonly lastUseful: number;
  /** The orders she suggested lately, with when. */
  readonly orders: readonly { readonly command: ToolCommand; readonly at: number }[];
}

export const SILENT_VOICE: Voice = { heard: {}, lastSaid: -Infinity, lastUseful: -Infinity, orders: [] };

/** Seconds a situation must be over before the same one counts as new again. */
export const FORGET_SECONDS = 30;
/** Seconds after a suggestion before one that is not vital, and between two that are only useful. */
export const SPACING_SECONDS = 10;
export const USEFUL_SECONDS = 30;
/** Seconds during which MIRA does not suggest the opposite of an order she suggested. */
export const CHANGE_OF_MIND_SECONDS = 60;

/** The same switch the other way, or the same machine sent the other way. */
export function undoes(one: ToolCommand, other: ToolCommand): boolean {
  const ways = flipped(one);
  return Object.keys(ways).length > 0 && JSON.stringify({ ...one, ...ways }) === JSON.stringify(other);
}

/** The fields of an order that say which way it goes, the other way. */
function flipped(command: ToolCommand): Partial<Record<string, boolean>> {
  const ways = Object.entries(command).filter(([, value]) => typeof value === "boolean");
  return Object.fromEntries(ways.map(([key, value]) => [key, !value]));
}

function isDue(voice: Voice, suggestion: Suggestion, now: number): boolean {
  if (Object.hasOwn(voice.heard, suggestion.id)) {
    return false;
  }
  const command = suggestion.command;
  if (command && voice.orders.some((said) => now - said.at < CHANGE_OF_MIND_SECONDS && undoes(said.command, command))) {
    return false;
  }
  if (suggestion.priority === "vital") {
    return true;
  }
  const spaced = now - voice.lastSaid >= SPACING_SECONDS;
  return spaced && (suggestion.priority === "urgent" || now - voice.lastUseful >= USEFUL_SECONDS);
}

function note(voice: Voice, suggestion: Suggestion, now: number): Voice {
  const { priority, command } = suggestion;
  return {
    heard: { ...voice.heard, [suggestion.id]: now },
    lastSaid: suggestion.crisis === null ? now : voice.lastSaid,
    lastUseful: priority === "useful" ? now : voice.lastUseful,
    orders: command
      ? [...voice.orders.filter((said) => now - said.at < CHANGE_OF_MIND_SECONDS), { command, at: now }]
      : voice.orders,
  };
}

/**
 * What MIRA brings up now out of the suggestions as they stand, at a time in seconds of play: every vital one not said
 * yet, and at most one other once the last one is far enough; only the advice on a crisis while one waits. The
 * situations over long enough are forgotten.
 */
export function listen(
  voice: Voice,
  suggestions: readonly Suggestion[],
  now: number,
): { voice: Voice; fresh: Suggestion[] } {
  const live = new Set(suggestions.map(({ id }) => id));
  const kept = Object.entries(voice.heard).filter(([id, at]) => live.has(id) || now - at < FORGET_SECONDS);
  const heard = Object.fromEntries(kept.map(([id, at]) => [id, live.has(id) ? now : at]));
  let current: Voice = { ...voice, heard };
  const fresh: Suggestion[] = [];
  // While a crisis waits, only its advice is said: the rest waits for its answer, which may change everything. Once
  // one that is not vital is said, the spacing holds back the others.
  const crisis = suggestions.some((suggestion) => suggestion.crisis !== null);
  for (const suggestion of suggestions) {
    if ((!crisis || suggestion.crisis !== null) && isDue(current, suggestion, now)) {
      fresh.push(suggestion);
      current = note(current, suggestion, now);
    }
  }
  return { voice: current, fresh };
}
