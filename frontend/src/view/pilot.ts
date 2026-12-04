import { type Autopilot, MACHINE_IDS, type MachineId, type MissionState } from "../game/state";
import { surveyDrone } from "../game/survey";
import { type Destination, destination } from "../game/sites";
import type { ZoneId } from "../game/zones";
import { MACHINE_NAMES } from "./activity";
import { shout } from "./pages";

/** The list open over the feed of the survey drone: where to go, which machine to follow, or none. */
export type PilotMenu = "goto" | "follow" | null;

/** The zones the autopilot flies to, in the order of their digit. */
export const DESTINATIONS: readonly ZoneId[] = ["dune7", "camp", "solarField", "sampling", "helisurface"];
/** Digits left after the zones for the sites discovered: the last ones found take them. */
const SITE_DIGITS = 9 - DESTINATIONS.length;

/** Where the autopilot may fly, by digit: the zones, then the sites discovered last. */
export function destinations(mission: MissionState): readonly Destination[] {
  const sites = mission.exploration.found.map(({ site }) => site).slice(-SITE_DIGITS);
  return [...DESTINATIONS, ...sites];
}

/** What a key does to the autopilot from the drone screen: open or close a list, or give an order. */
export type PilotAction =
  | { readonly kind: "menu"; readonly menu: PilotMenu }
  | { readonly kind: "engage"; readonly autopilot: Autopilot | null };

/** Keys of the autopilot by `KeyboardEvent.code`, the same place on any layout. */
const MENU_CODES: Readonly<Record<string, Exclude<PilotMenu, null>>> = { KeyG: "goto", KeyF: "follow" };
const MAP_CODE = "KeyC";
const HOLD_CODE = "KeyX";

/** The machines out that the survey drone can follow: every one deployed but itself, in the order of their digit. */
export function followable(mission: MissionState): readonly MachineId[] {
  const flown = surveyDrone(mission)?.machine;
  return MACHINE_IDS.filter((id) => id !== flown && mission.machines[id].deployed);
}

/** The order for an entry of a list, by its rank from 0, or `null` past its end. */
function chosen(menu: Exclude<PilotMenu, null>, rank: number, mission: MissionState): Autopilot | null {
  if (menu === "goto") {
    const zone = destinations(mission).at(rank);
    return zone ? { mode: "goto", zone } : null;
  }
  const machine = followable(mission).at(rank);
  return machine ? { mode: "follow", machine } : null;
}

/** The rank from 0 of a digit key, on the top row or the keypad, or -1 for another key. */
function rankOf(code: string): number {
  const digit = code.startsWith("Digit") || code.startsWith("Numpad") ? Number(code.slice(-1)) : 0;
  return digit >= 1 ? digit - 1 : -1;
}

/** A key while a list is open: Escape or its own letter closes it, a digit picks in it and is taken even past its end. */
function pickIn(menu: Exclude<PilotMenu, null>, code: string, mission: MissionState): PilotAction | null {
  if (code === "Escape" || MENU_CODES[code] === menu) {
    return { kind: "menu", menu: null };
  }
  const rank = rankOf(code);
  if (rank < 0) {
    return null;
  }
  const autopilot = chosen(menu, rank, mission);
  return autopilot ? { kind: "engage", autopilot } : { kind: "menu", menu };
}

/**
 * What a key does to the autopilot of the survey drone, by its `KeyboardEvent.code`, or `null` when it has nothing
 * to do with it: G opens the list of the zones, F the list of the machines out, C asks MIRA to take the photos of
 * the canyon now, and X stops the autopilot, hovering.
 */
export function pilotAction(menu: PilotMenu, code: string, mission: MissionState): PilotAction | null {
  const picked = menu ? pickIn(menu, code, mission) : null;
  if (picked) {
    return picked;
  }
  if (code in MENU_CODES) {
    return { kind: "menu", menu: MENU_CODES[code] };
  }
  if (code === MAP_CODE) {
    return { kind: "engage", autopilot: { mode: "map" } };
  }
  return code === HOLD_CODE ? { kind: "engage", autopilot: null } : null;
}

/** The lines of a list open over the feed, a title then one entry per digit; none while closed. */
export function menuLines(menu: PilotMenu, mission: MissionState): readonly string[] {
  if (menu === "goto") {
    return ["ALLER A :", ...destinations(mission).map((zone, rank) => `${rank + 1} ${shout(destination(zone).label)}`)];
  }
  if (menu === "follow") {
    const machines = followable(mission);
    const entries = machines.map((id, rank) => `${rank + 1} ${MACHINE_NAMES[id]}`);
    return ["SUIVRE :", ...(entries.length > 0 ? entries : ["AUCUNE MACHINE DEHORS"])];
  }
  return [];
}
