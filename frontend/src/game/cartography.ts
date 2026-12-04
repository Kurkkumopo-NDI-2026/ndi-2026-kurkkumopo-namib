import { cellsWithin, type Discovery, TERRITORY_CELL } from "./exploration";
import { CANYON, type Point } from "./relief";
import type { SiteId } from "./sites";
import type { MissionState } from "./state";
import { CANYON_VIEWS, shotShare } from "./survey";
import type { System } from "./tick";

/**
 * The map of the canyon, the objective of the first day, in three steps: the survey drone photographs the views of
 * the canyon, the QG reads the photos and sends back the map, then the mule drives to a site of the canyon.
 */
export type CartographyStage = "photos" | "analysis" | "rover" | "done";

/** Mission minutes the QG takes to read the photos, while the antenna carries them: about twenty real seconds. */
export const ANALYSIS_MINUTES = 60;

/** The sites of the canyon: the mule only drives there once the QG has sent its map. */
export const CANYON_SITES: readonly SiteId[] = ["belvedere", "seep", "mouth", "acacia"];

/** What each step weighs in the objective: the photos, their analysis, the trip of the mule. */
const WEIGHTS = { photos: 0.4, analysis: 0.3, rover: 0.3 } as const;

/** True once the QG has sent the map of the canyon. */
export function isCharted(state: MissionState): boolean {
  return state.survey.analysis >= 1;
}

/** True when a site is in the canyon. */
export function inCanyonSites(site: SiteId): boolean {
  return CANYON_SITES.includes(site);
}

/** The antenna carries the photos while it runs on the camp's energy. */
export function isTransmitting(state: MissionState): boolean {
  return !state.devices.antenna.standby && state.resources.energy > 0;
}

/** How far the mule is on its way out to a site of the canyon, from 0 to 1: none before the map is in. */
export function roverShare(state: MissionState): number {
  const expedition = state.exploration.expedition;
  if (!expedition || !isCharted(state) || !inCanyonSites(expedition.site)) {
    return 0;
  }
  return Math.min(1, expedition.travelled / expedition.length);
}

/** Share of the map of the canyon done over its three steps, from 0 to 1. */
export function cartographyProgress(state: MissionState): number {
  const rover = roverShare(state);
  if (rover >= 1) {
    return 1;
  }
  return WEIGHTS.photos * shotShare(state) + WEIGHTS.analysis * state.survey.analysis + WEIGHTS.rover * rover;
}

/** The step the map of the canyon stands at. */
export function cartographyStage(state: MissionState): CartographyStage {
  if (state.objectives.some(({ id, done }) => id === "survey" && done)) {
    return "done";
  }
  if (shotShare(state) < 1) {
    return "photos";
  }
  return isCharted(state) ? "rover" : "analysis";
}

/** Metres between the points of the course of the canyon the map is revealed around. */
const CHART_STEP = 20;

function alongCourse(): Point[] {
  return CANYON.path.slice(1).flatMap((to, rank) => {
    const from = CANYON.path[rank];
    const count = Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / CHART_STEP);
    return Array.from({ length: count + 1 }, (_, step): Point => {
      const share = step / count;
      return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
    });
  });
}

/** The cells of the territory the map of the canyon shows: its course, its shelf and the sand along it. */
export const CANYON_CELLS: readonly number[] = [
  ...new Set(alongCourse().flatMap(([x, z]) => cellsWithin(x, z, CANYON.shelfHalf + TERRITORY_CELL))),
];

/** The map of the QG comes in: the canyon is known on the map TV, and the views photographed are sites to go to. */
function chart(state: MissionState): MissionState {
  const { exploration } = state;
  const explored = [...new Set([...exploration.explored, ...CANYON_CELLS])].sort((a, b) => a - b);
  const known = new Set(exploration.found.map(({ site }) => site));
  const located: Discovery[] = CANYON_VIEWS.filter(({ site }) => !known.has(site)).map(({ site }) => ({
    site,
    day: state.day,
    minute: state.minute,
  }));
  return { ...state, exploration: { ...exploration, explored, found: [...exploration.found, ...located] } };
}

/**
 * The QG reads the photos as mission minutes go by, once every view is taken and while the antenna carries them.
 * When it is done, its map of the canyon comes in.
 */
export const analyse: System = (state, minutes) => {
  if (shotShare(state) < 1 || isCharted(state) || !isTransmitting(state)) {
    return state;
  }
  const analysis = Math.min(1, state.survey.analysis + minutes / ANALYSIS_MINUTES);
  const read = { ...state, survey: { ...state.survey, analysis } };
  return analysis >= 1 ? chart(read) : read;
};
