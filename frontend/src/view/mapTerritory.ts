import { MULE_SPEED, planExpedition } from "../game/expedition";
import { TERRITORY_CELL, TERRITORY_CELLS } from "../game/exploration";
import type { Point } from "../game/relief";
import { type Site, SITE_IDS, SITES } from "../game/sites";
import type { MissionState } from "../game/state";
import { foundSites, territoryShare } from "../game/territory";
import {
  circle,
  type Dot,
  inFrame,
  type MapWhere,
  type MapWindow,
  projectAt,
  rect,
  type Shape,
  text,
  toMapAt,
  windowOf,
} from "./mapDraw";
import { type Box, type Label, markBox } from "./mapLabels";
import type { MapView } from "./mapShapes";
import { clip, shout } from "./pages";

/** The side panel of the map of the territory, right of the frame. */
const PANEL = { left: 572, width: 218, top: 64, row: 20, plan: 316, legend: 470, keys: 552 } as const;
/** Characters a line of the list holds, and a line of the expedition in its smaller type. */
const PANEL_COLUMNS = 27;
const PLAN_COLUMNS = 30;
/** Digits that pick a site in the list, in its order: the tenth is 0. */
export const SITE_KEYS = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];

/** The cells of a row of the territory left unexplored, as runs of neighbours: [first column, columns]. */
function unexploredRuns(explored: readonly number[], row: number, columns: number): (readonly [number, number])[] {
  const runs: [number, number][] = [];
  for (let column = 0; column < columns; column += 1) {
    if (explored.includes(row * columns + column)) {
      continue;
    }
    const last = runs.at(-1);
    if (last && last[0] + last[1] === column) {
      last[1] += 1;
    } else {
      runs.push([column, 1]);
    }
  }
  return runs;
}

/** The window of the ground the map shows: its scale, moved as the explorer moved it. */
export function viewWindow(view: MapView): MapWindow {
  return windowOf(view.scale, view.pan);
}

/** The territory not explored yet, left dark over the relief, row after row. */
export function fogShapes(state: MissionState, scale: MapWhere): Shape[] {
  const columns = Math.round(Math.sqrt(TERRITORY_CELLS.length));
  const shapes: Shape[] = [];
  for (let row = 0; row < columns; row += 1) {
    for (const [first, count] of unexploredRuns(state.exploration.explored, row, columns)) {
      const corner = TERRITORY_CELLS[row * columns + first];
      const [x1, y1] = toMapAt(scale, corner.x - TERRITORY_CELL / 2, corner.z - TERRITORY_CELL / 2);
      const [x2, y2] = toMapAt(scale, corner.x + TERRITORY_CELL * (count - 0.5), corner.z + TERRITORY_CELL / 2);
      if (x2 > x1 && y2 > y1) {
        shapes.push(rect(x1, y1, x2 - x1, y2 - y1, "back", true));
      }
    }
  }
  return shapes;
}

/** The site picked in the side panel, among those discovered, or null while none is. */
export function pickedSite(state: MissionState, view: MapView): Site | null {
  const sites = foundSites(state);
  return sites.length === 0 ? null : sites[view.selected % sites.length];
}

/** The sites discovered whose centre the frame holds, with where it falls and their radius on the canvas. */
function shownSites(state: MissionState, view: MapView): (readonly [Site, Dot, number])[] {
  const window = viewWindow(view);
  return foundSites(state)
    .filter((site) => inFrame(window, site.x, site.z))
    .map((site) => [site, projectAt(window, site.x, site.z), Math.max(5, Math.round(site.radius * window.scale))] as const);
}

/**
 * The sites discovered, each a circle; the one picked brighter. Undiscovered ones are not drawn, nor those whose
 * centre falls out of the frame.
 */
export function siteShapes(state: MissionState, view: MapView): Shape[] {
  const picked = pickedSite(state, view);
  return shownSites(state, view).flatMap(([site, [x, y], r]) => {
    const tone = site === picked ? "ink" : "warning";
    return [circle(x, y, r, tone, false), circle(x, y, 2, tone, true)];
  });
}

/** The names of the sites drawn, the one picked first: above its circle, else under it, else beside it. */
export function siteLabels(state: MissionState, view: MapView): Label[] {
  const picked = pickedSite(state, view);
  const labels = shownSites(state, view).map(([site, [x, y], r]): Label => ({
    words: shout(site.name),
    tone: site === picked ? "ink" : "warning",
    size: 12,
    spots: [
      { x, y: y - r - 8, align: "center" },
      { x, y: y + r + 8, align: "center" },
      { x: x + r + 4, y, align: "left" },
      { x: x - r - 4, y, align: "right" },
    ],
  }));
  return labels.sort((a, b) => Number(b.tone === "ink") - Number(a.tone === "ink"));
}

/** The centres of the sites drawn, which no label covers. */
export function siteMarks(state: MissionState, view: MapView): Box[] {
  return shownSites(state, view).map(([, at]) => markBox(at, 3));
}

function pathDots(window: MapWindow, path: readonly Point[]): Dot[] {
  return path.map(([x, z]) => projectAt(window, x, z));
}

/** The itinerary of the mule: driven solid while it is out, else the one planned to the site picked, in dashes. */
export function routeShapes(state: MissionState, view: MapView): Shape[] {
  const window = viewWindow(view);
  const expedition = state.exploration.expedition;
  if (expedition) {
    return [{ kind: "line", points: pathDots(window, expedition.path), tone: "ink", width: 3 }];
  }
  const picked = pickedSite(state, view);
  const itinerary = picked && planExpedition(state, picked.id).itinerary;
  return itinerary
    ? [{ kind: "line", points: pathDots(window, itinerary.path), tone: "warning", width: 2, dashed: true }]
    : [];
}

/** Mission minutes as hours and minutes. */
export function formatDuration(minutes: number): string {
  const rounded = Math.round(minutes);
  return `${Math.floor(rounded / 60)} H ${String(rounded % 60).padStart(2, "0")}`;
}

function listShapes(state: MissionState, view: MapView): Shape[] {
  const sites = foundSites(state);
  if (sites.length === 0) {
    return [
      text(PANEL.left, PANEL.top + PANEL.row * 1.5, "AUCUN SITE CONNU", "dim", 13),
      text(PANEL.left, PANEL.top + PANEL.row * 2.5, "FAIRE VOLER LE DRONE", "dim", 13),
      text(PANEL.left, PANEL.top + PANEL.row * 3.5, "HORS DU CAMP", "dim", 13),
    ];
  }
  const picked = pickedSite(state, view);
  return sites.flatMap((site, rank) => {
    const y = PANEL.top + PANEL.row * (rank + 1.5);
    const words = clip(`${SITE_KEYS[rank]} ${shout(site.name)}`, PANEL_COLUMNS);
    return site === picked
      ? [rect(PANEL.left - 4, y - PANEL.row / 2, PANEL.width + 8, PANEL.row - 2, "ink", true), text(PANEL.left, y, words, "back", 13)]
      : [text(PANEL.left, y, words, "ink", 13)];
  });
}

/** Lines of the panel under the list, from PANEL.plan down, in their tones. */
function planLines(lines: readonly (readonly [string, Shape["tone"]])[]): Shape[] {
  return lines.map(([words, tone], rank) => text(PANEL.left, PANEL.plan + rank * 18, clip(words, PLAN_COLUMNS), tone, 12));
}

/** The expedition under way: where to, and what is left to drive. */
function underWay(state: MissionState): Shape[] {
  const expedition = state.exploration.expedition;
  if (!expedition) {
    return [];
  }
  const left = Math.max(0, 2 * expedition.length - expedition.travelled);
  return planLines([
    ["MULE EN EXPEDITION", "ink"],
    [shout(SITES[expedition.site].name), "ink"],
    [`RESTE ${Math.round(left)} M · ${formatDuration(left / MULE_SPEED)}`, "ink"],
  ]);
}

/** The expedition to the site picked, as it would go: its figures, its hazards, and whether the mule may go. */
function planShapes(state: MissionState, view: MapView): Shape[] {
  const picked = pickedSite(state, view);
  if (state.exploration.expedition || !picked) {
    return underWay(state);
  }
  const plan = planExpedition(state, picked.id);
  const figures: (readonly [string, Shape["tone"]])[] = plan.itinerary
    ? [
        [`ALLER-RETOUR ${Math.round(2 * plan.itinerary.length)} M`, "ink"],
        [`DUREE ${formatDuration(plan.minutes)} · BATT ${Math.ceil(plan.battery)} %`, "ink"],
      ]
    : [];
  return planLines([
    ["MULE VERS CE SITE", "ink"],
    [shout(picked.brings), "dim"],
    ...figures,
    ...plan.hazards.map((hazard): readonly [string, Shape["tone"]] => [hazard, "warning"]),
    plan.refusal ? [plan.refusal, "danger"] : ["ENTREE : ENVOYER LA MULE", "ink"],
  ]);
}

/** What the colours of the relief stand for, in words: the tube has no room for samples of a picture. */
const GROUND_LEGEND = ["VERT DUNES · AMBRE ROCHE", "BLEU LIT DU CANYON · BLANC SEL", "ROUGE CREVASSES · NOIR INCONNU"];

/**
 * The side panel of the map of the territory: the exploration so far, the sites discovered by digit, the expedition
 * of the mule to the one picked or under way, what the colours stand for, and the keys that work.
 */
export function panelShapes(state: MissionState, view: MapView): Shape[] {
  const known = `${state.exploration.found.length} / ${SITE_IDS.length} SITES · ${Math.floor(territoryShare(state) * 100)} %`;
  return [
    text(PANEL.left, PANEL.top - 6, known, "ink", 15),
    ...listShapes(state, view),
    ...planShapes(state, view),
    ...GROUND_LEGEND.map((words, rank) => text(PANEL.left, PANEL.legend + rank * 17, words, "ink", 12)),
    ...keyLines(state).map((words, rank) => text(PANEL.left, PANEL.keys + rank * 18, words, "ink", 13)),
  ];
}

/** The keys that do something on the map of the territory as it stands: picking a site needs two to pick from. */
function keyLines(state: MissionState): string[] {
  const picking = foundSites(state).length > 1 ? ["CHIFFRE, HAUT BAS : SITE"] : [];
  return [...picking, "T, MOLETTE : ECHELLE CAMP"];
}
