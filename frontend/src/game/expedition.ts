import { inCanyonSites, isCharted } from "./cartography";
import type { Expedition } from "./exploration";
import { groundsAlong, type Itinerary, itineraryTo } from "./itinerary";
import { DEGRADED_DRAIN, HEAT_LIMIT, OVERHEAT_DEGRADED, ROBOT_DRAIN } from "./machines";
import { WORK } from "./mission";
import { inCrevasseField, type Point } from "./relief";
import { type SiteId, SITES } from "./sites";
import { DAY_END, type Machine, type MissionState } from "./state";
import { isFound } from "./territory";
import type { System } from "./tick";
import { weatherAt } from "./weather";

/**
 * Metres the mule drives per mission minute on an expedition, on its own along an itinerary: about 9 m per real
 * second. The near sites of the canyon are less than an hour out and back, short enough to go in the heat of the
 * day without harm; the far ones take longer than its motors bear above HEAT_LIMIT.
 */
export const MULE_SPEED = 6;
/** Battery points the mule must have left on its return, in case. */
export const BATTERY_RESERVE = 10;
/** Litres of water the mule brings back from the seep of the canyon, every time. */
export const WATER_HAUL = 6;
/** Mission minutes between the checks of the heat over a planned trip. */
const HEAT_STEP = 10;

/** A trip of the mule as planned from the map, before it is ordered: what it costs, what it risks, or why it cannot go. */
export interface ExpeditionPlan {
  readonly site: SiteId;
  readonly itinerary: Itinerary | null;
  /** Mission minutes out and back. */
  readonly minutes: number;
  /** Battery points the trip takes. */
  readonly battery: number;
  /** Difficult passages and risks on the way, in plain capitals. */
  readonly hazards: readonly string[];
  /** Why the mule cannot go, in plain capitals, or null when it can. */
  readonly refusal: string | null;
}

const PASSAGES: readonly (readonly [ReturnType<typeof groundsAlong>[number], string])[] = [
  ["crevasses", "PASSAGE DIFFICILE : CREVASSES"],
  ["canyonBed", "PASSAGE ETROIT : LIT DU CANYON"],
];

function pace(mule: Machine): number {
  return mule.status === "degraded" ? 0.5 : 1;
}

/** Minutes of a trip leaving now that the air spends above the heat the motors bear. */
function hotMinutes(start: number, minutes: number): number {
  let hot = 0;
  for (let minute = start; minute < start + minutes; minute += HEAT_STEP) {
    hot += weatherAt(minute).air > HEAT_LIMIT ? HEAT_STEP : 0;
  }
  return hot;
}

function hazardsOf(itinerary: Itinerary, start: number, minutes: number): string[] {
  const grounds = groundsAlong(itinerary.path);
  const passages = PASSAGES.filter(([ground]) => grounds.includes(ground)).map(([, text]) => text);
  const heat = hotMinutes(start, minutes) > OVERHEAT_DEGRADED ? ["CHALEUR : MULE EN SURCHAUFFE"] : [];
  return [...passages, ...heat];
}

/** The mule works today for the objective of the day: cleaning the panels, bringing back the samples. */
function busyToday(state: MissionState): boolean {
  return state.objectives.some(
    (objective) => objective.day === state.day && !objective.done && WORK[objective.id]?.workers.includes("mule"),
  );
}

/** Why the mule cannot leave at all for now, whatever the site, or null. */
function muleRefusal(state: MissionState): string | null {
  if (state.exploration.expedition) {
    return "MULE DEJA EN EXPEDITION";
  }
  if (state.machines.mule.status === "down") {
    return "MULE EN PANNE";
  }
  if (state.snake) {
    return "SERPENT : ROBOTS AU CAMP";
  }
  return busyToday(state) ? "MULE RESERVEE A L'OBJECTIF" : null;
}

/** Why the trip to a site cannot be done, or null. */
function tripRefusal(state: MissionState, itinerary: Itinerary | null, minutes: number, battery: number): string | null {
  if (!itinerary) {
    return "AUCUN PASSAGE POUR LA MULE";
  }
  if (battery > state.machines.mule.battery - BATTERY_RESERVE) {
    return `BATTERIE INSUFFISANTE : ${Math.ceil(battery + BATTERY_RESERVE)} % REQUIS`;
  }
  return state.minute + minutes > DAY_END ? "RETOUR APRES LA NUIT" : null;
}

/**
 * The trip of the mule to a site and back as it would go if ordered now: its itinerary, its duration at the speed of
 * the mule, the battery it takes with a reserve left, its hazards, and why it is refused: a site not discovered, a
 * site of the canyon before the QG sent its map, the mule away, broken down, kept in by a snake or due on the objective of the day, no way, not enough battery, or a
 * return after dusk.
 */
export function planExpedition(state: MissionState, site: SiteId): ExpeditionPlan {
  const itinerary = itineraryTo(site);
  const mule = state.machines.mule;
  const minutes = itinerary ? (2 * itinerary.length) / (MULE_SPEED * pace(mule)) : 0;
  const battery = minutes * ROBOT_DRAIN * (mule.status === "degraded" ? DEGRADED_DRAIN : 1);
  const hazards = itinerary ? hazardsOf(itinerary, state.minute, minutes) : [];
  const unknown = isFound(state, site) ? null : "SITE NON DECOUVERT";
  const uncharted = inCanyonSites(site) && !isCharted(state) ? "CANYON SANS CARTE DU QG" : null;
  const refusal = unknown ?? uncharted ?? muleRefusal(state) ?? tripRefusal(state, itinerary, minutes, battery);
  return { site, itinerary, minutes, battery, hazards, refusal };
}

/** Sends the mule to a site and back, out of the camp at once. Refused, the mission unchanged, as the plan says. */
export function launchExpedition(state: MissionState, site: SiteId): MissionState {
  const plan = planExpedition(state, site);
  if (plan.refusal || !plan.itinerary) {
    return state;
  }
  const expedition: Expedition = { site, path: plan.itinerary.path, length: plan.itinerary.length, travelled: 0 };
  return {
    ...state,
    machines: { ...state.machines, mule: { ...state.machines.mule, deployed: true } },
    exploration: { ...state.exploration, expedition },
  };
}

/** A point of the ground and the heading there as the models count it: 0 towards +z, π/2 towards +x. */
export interface Placed {
  readonly x: number;
  readonly z: number;
  readonly heading: number;
}

function span(path: readonly Point[], index: number): number {
  return Math.hypot(path[index][0] - path[index - 1][0], path[index][1] - path[index - 1][1]);
}

/** The point at a distance along a broken line of two points or more, facing along it; its end past its length. */
function along(path: readonly Point[], distance: number): Placed {
  let left = Math.max(0, distance);
  let index = 1;
  while (index < path.length - 1 && left > span(path, index)) {
    left -= span(path, index);
    index += 1;
  }
  const [from, to] = [path[index - 1], path[index]];
  const share = Math.min(1, left / span(path, index));
  const [dx, dz] = [to[0] - from[0], to[1] - from[1]];
  return { x: from[0] + dx * share, z: from[1] + dz * share, heading: Math.atan2(dx, dz) };
}

/** Where the mule is on an expedition: out along the itinerary, then back along it, facing the way it drives. */
function placeOf({ path, length, travelled }: Expedition): Placed {
  return travelled <= length ? along(path, travelled) : along([...path].reverse(), travelled - length);
}

/** Where the mule is on its expedition, or null without one. */
export function expeditionPose(state: MissionState): Placed | null {
  const expedition = state.exploration.expedition;
  return expedition ? placeOf(expedition) : null;
}

/** What the mule brings back from a site: water from the seep every time, a part from the wreck once. */
function haul(state: MissionState, site: SiteId): MissionState {
  const { effect } = SITES[site];
  const { resources, exploration } = state;
  if (effect === "water") {
    return { ...state, resources: { ...resources, water: resources.water + WATER_HAUL } };
  }
  if (effect === "part" && !exploration.hauled.includes(site)) {
    const hauled = [...exploration.hauled, site];
    return { ...state, resources: { ...resources, parts: resources.parts + 1 }, exploration: { ...exploration, hauled } };
  }
  return state;
}

/** The expedition is over: the mule is docked at the camp, where it charges. */
function endExpedition(state: MissionState): MissionState {
  const mule = { ...state.machines.mule, deployed: false };
  return { ...state, machines: { ...state.machines, mule }, exploration: { ...state.exploration, expedition: null } };
}

/** A mule driving in the field of crevasses gets a wheel caught: it is degraded, at worst. */
function crossCrevasses(state: MissionState, expedition: Expedition): MissionState {
  const { x, z } = placeOf(expedition);
  const mule = state.machines.mule;
  if (mule.status !== "ok" || !inCrevasseField(x, z)) {
    return state;
  }
  return { ...state, machines: { ...state.machines, mule: { ...mule, status: "degraded" } } };
}

/**
 * The mule drives its expedition as mission minutes go by, slower once degraded, not at all broken down. Called
 * back, it drops the expedition; at nightfall it is brought home; back at the camp, it docks with what it hauled.
 */
export const runExpedition: System = (state, minutes, before) => {
  const expedition = state.exploration.expedition;
  if (!expedition) {
    return state;
  }
  const mule = state.machines.mule;
  if (!mule.deployed || state.day !== before.day) {
    return endExpedition(state);
  }
  if (mule.status === "down") {
    return state;
  }
  const driven = { ...expedition, travelled: expedition.travelled + MULE_SPEED * pace(mule) * minutes };
  const moved = crossCrevasses({ ...state, exploration: { ...state.exploration, expedition: driven } }, driven);
  return driven.travelled >= 2 * driven.length ? endExpedition(haul(moved, driven.site)) : moved;
};
