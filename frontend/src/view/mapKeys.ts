import type { Command } from "../game/commands";
import type { MissionState } from "../game/state";
import { foundSites } from "../game/territory";
import { clampPan, type MapScale } from "./mapDraw";
import type { MapView } from "./mapShapes";
import { pickedSite, SITE_KEYS } from "./mapTerritory";

/** What a key does on the map TV in full view: the view it leaves, and the order it gives, if any. */
export interface MapAction {
  readonly view: MapView;
  readonly command: Command | null;
}

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };
const SEND_CODES = ["Enter", "NumpadEnter"];

/** The digit of a key, on the top row or the keypad, or null. */
function digitOf(code: string): string | null {
  const digit = code.slice(-1);
  const keyed = code.startsWith("Digit") || code.startsWith("Numpad");
  return keyed && digit >= "0" && digit <= "9" ? digit : null;
}

function pick(view: MapView, mission: MissionState, code: string): MapView | null {
  const count = foundSites(mission).length;
  if (count === 0) {
    return null;
  }
  const digit = digitOf(code);
  if (digit !== null) {
    const rank = SITE_KEYS.indexOf(digit);
    return rank < count ? { ...view, selected: rank } : view;
  }
  const step = STEPS[code];
  if (step === undefined) {
    return null;
  }
  return { ...view, selected: (view.selected + step + count) % count };
}

/** The view at a scale, back where the scale first shows, the site picked kept. */
function atScale(view: MapView, scale: MapScale): MapView {
  return { scale, selected: view.selected, pan: [0, 0] };
}

/**
 * What a key does on the map TV, by its `KeyboardEvent.code`, or null when it has nothing to do with it: T switches
 * between the territory and the camp, a digit or the up and down arrows pick a site discovered, Enter sends the mule
 * there and back. A digit past the end of the list is taken, and changes nothing; while no site is known, the digits,
 * the arrows and Enter have nothing to do.
 */
export function mapAction(view: MapView, code: string, mission: MissionState): MapAction | null {
  if (code === "KeyT") {
    return { view: atScale(view, view.scale === "territory" ? "camp" : "territory"), command: null };
  }
  if (SEND_CODES.includes(code)) {
    const site = pickedSite(mission, view);
    return site ? { view, command: { type: "expedition", site: site.id } } : null;
  }
  const picked = pick(view, mission, code);
  return picked ? { view: picked, command: null } : null;
}

/** The map moved by the mouse, in pixels of the frame east and south, kept on the territory. */
export function panMap(view: MapView, dx: number, dy: number): MapView {
  const [east, south] = view.pan ?? [0, 0];
  return { ...view, pan: clampPan(view.scale, [east + dx, south + dy]) };
}

/** The map zoomed in on the camp, or out on the whole territory; a view already at that scale stays as it is. */
export function zoomMap(view: MapView, closer: boolean): MapView {
  const scale = closer ? "camp" : "territory";
  return view.scale === scale ? view : atScale(view, scale);
}
