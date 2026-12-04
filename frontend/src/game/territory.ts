import { cellsWithin, type Discovery, TERRITORY_CELLS } from "./exploration";
import { type Site, SITE_IDS, SITES } from "./sites";
import type { MissionState } from "./state";
import { surveyDrone } from "./survey";

/**
 * The camera of the survey drone reveals the territory within a radius that grows with its height: REVEAL_BASE
 * metres plus REVEAL_SPREAD per metre of height, at most REVEAL_MOST. At the cruise height of 12 m, 34 m around it.
 * The drone is the explorer's eye: the robots drive routes the rules do not follow, and reveal nothing.
 */
const REVEAL_BASE = 10;
const REVEAL_SPREAD = 2;
const REVEAL_MOST = 80;
/** Mission minutes a discovery stays news: on the feed of the drone and in the alerts. */
export const NEWS_MINUTES = 20;

/** Radius of the territory the camera reveals from a height above the sand, in metres. */
export function revealRadius(altitude: number): number {
  return Math.min(REVEAL_MOST, REVEAL_BASE + REVEAL_SPREAD * Math.max(0, altitude));
}

function merge(known: readonly number[], seen: readonly number[]): readonly number[] {
  const fresh = seen.filter((index) => !known.includes(index));
  return fresh.length === 0 ? known : [...known, ...fresh].sort((a, b) => a - b);
}

/**
 * The survey drone reveals the cells under its camera and discovers the sites it comes within the radius of, in the
 * order of the list when two come at once. Mission time must go by: nothing is found while a crisis stops the clock.
 */
export function explore(state: MissionState): MissionState {
  const drone = surveyDrone(state);
  if (!drone) {
    return state;
  }
  const { exploration } = state;
  const explored = merge(exploration.explored, cellsWithin(drone.x, drone.z, revealRadius(drone.altitude)));
  const known = new Set(exploration.found.map(({ site }) => site));
  const found: Discovery[] = SITE_IDS.filter(
    (id) => !known.has(id) && Math.hypot(SITES[id].x - drone.x, SITES[id].z - drone.z) <= SITES[id].radius,
  ).map((site) => ({ site, day: state.day, minute: state.minute }));
  if (explored === exploration.explored && found.length === 0) {
    return state;
  }
  return { ...state, exploration: { ...exploration, explored, found: [...exploration.found, ...found] } };
}

/** True once a site has been discovered. */
export function isFound(state: MissionState, site: Site["id"]): boolean {
  return state.exploration.found.some((discovery) => discovery.site === site);
}

/** The sites discovered, in the order they were. */
export function foundSites(state: MissionState): readonly Site[] {
  return state.exploration.found.map(({ site }) => SITES[site]);
}

/** Share of the territory explored, from 0 to 1. */
export function territoryShare(state: MissionState): number {
  return state.exploration.explored.length / TERRITORY_CELLS.length;
}

/** The exploration objective as the screens state it, in plain capitals. */
export function explorationLabel(state: MissionState): string {
  const percent = Math.floor(territoryShare(state) * 100);
  return `EXPLORER : ${state.exploration.found.length} / ${SITE_IDS.length} SITES · ${percent} % DU TERRITOIRE`;
}

/**
 * The exploration of the day in two French lines, for MIRA's recap at the end of a day: the sites discovered that
 * day, then how much of the territory is known.
 */
export function dayExploration(state: MissionState): readonly string[] {
  const today = state.exploration.found.filter((discovery) => discovery.day === state.day).map(({ site }) => SITES[site].name);
  const percent = Math.floor(territoryShare(state) * 100);
  const known = `Territoire connu : ${percent} %, ${state.exploration.found.length} sites sur ${SITE_IDS.length}.`;
  if (today.length === 0) {
    return ["Aucun site découvert aujourd'hui.", known];
  }
  const sites = today.length === 1 ? "1 site découvert" : `${today.length} sites découverts`;
  return [`Aujourd'hui, ${sites} : ${today.join(", ")}.`, known];
}

/** The site discovered last, while it is still news: the same day, less than NEWS_MINUTES ago. */
export function recentDiscovery(state: MissionState): Site | null {
  const last = state.exploration.found.at(-1);
  if (!last || last.day !== state.day || state.minute - last.minute >= NEWS_MINUTES) {
    return null;
  }
  return SITES[last.site];
}

/** The sites discovered between two states of the mission, in the order they were. */
export function newDiscoveries(before: MissionState, after: MissionState): readonly Site[] {
  return after.exploration.found.slice(before.exploration.found.length).map(({ site }) => SITES[site]);
}

/** How much faster the report goes up once a site relays the radio: the summit of the massif. */
export const RELAY_PACE = 2;

/** Pace of the work of an objective owing to the territory: the report goes up faster through a relay found. */
export function relayPace(state: MissionState, objective: string): number {
  const relayed = foundSites(state).some((site) => site.effect === "relay");
  return objective === "report" && relayed ? RELAY_PACE : 1;
}
