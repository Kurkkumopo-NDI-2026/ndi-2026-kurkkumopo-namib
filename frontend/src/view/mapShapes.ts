import { MACHINE_IDS, type MachineId, type MissionState, RAID_DAYS } from "../game/state";
import { canyonViews } from "../game/survey";
import { type Zone, ZONES } from "../game/zones";
import { CAMP_LAYOUT, type ModelName } from "../scene/assets";
import { snakeAbout } from "../scene/campLook";
import { VIPER } from "../scene/outdoor";
import { type Fix, type Fixes, linkUp } from "./mapFixes";
import { formatClock } from "./hud";
import {
  circle,
  type Dot,
  FRAME,
  inFrame,
  line,
  MAP_SIZE,
  type MapScale,
  type MapTone,
  type MapWindow,
  projectAt,
  rect,
  type Shape,
  text,
  toMapAt,
  WINDOWS,
} from "./mapDraw";
import { besideSpots, type Box, cornerSpots, type Label, markBox, placeLabels } from "./mapLabels";
import { reliefShapes } from "./mapRelief";
import { fogShapes, panelShapes, routeShapes, siteLabels, siteMarks, siteShapes, viewWindow } from "./mapTerritory";
import { shout } from "./pages";

export type { Dot, MapScale, MapTone, Shape } from "./mapDraw";
export { MAP_SIZE } from "./mapDraw";

/** What the map TV shows: at which scale, and which of the sites discovered is picked in the side panel. */
export interface MapView {
  readonly scale: MapScale;
  /** Rank of the picked site among the sites discovered, in the order they were. */
  readonly selected: number;
  /** How far the explorer moved the map with the mouse, in pixels east and south of where the scale first shows. */
  readonly pan?: Dot;
}

/** The map as it first shows on the TV: the whole territory, the first site found picked. */
export const MAP_START: MapView = { scale: "territory", selected: 0 };
const CAMP_VIEW: MapView = { scale: "camp", selected: 0 };

/** Zones smaller than this many pixels of radius lie inside the camp: their name goes under them, small, or none. */
const SMALL_ZONE = 32;
const TINY_ZONE = 10;
/** Length of the scale bar at each scale, in metres. */
const SCALE_METRES: Readonly<Record<MapScale, number>> = { camp: 20, territory: 100 };
const TITLES: Readonly<Record<MapScale, string>> = { camp: "CARTE DU RAID", territory: "CARTE DU TERRITOIRE" };
const LEGEND = { left: 572, top: 96, step: 24 } as const;
/** Short names of the machines, as on the hologram captions. */
export const SHORT_NAMES: Readonly<Record<MachineId, string>> = { mule: "MULE", scout: "CH2019", drone1: "D1", drone2: "D2" };
const MARKER_RADIUS = 6;
const TICK_LENGTH = 14;

/** Where a point of the ground falls on the map of the camp, kept inside the frame so that a machine far out stays in sight. */
export function toMap(x: number, z: number): Dot {
  return toMapAt("camp", x, z);
}

/** The symbol of each piece of camp equipment, centred on a point of the canvas. */
const GLYPHS: Partial<Readonly<Record<ModelName, (x: number, y: number) => Shape[]>>> = {
  "tent-lab": (x, y) => [
    line(
      [
        [x - 7, y + 5],
        [x, y - 7],
        [x + 7, y + 5],
        [x - 7, y + 5],
      ],
      "ink",
    ),
  ],
  "solar-array": (x, y) => [
    rect(x - 9, y - 5, 18, 10, "ink", false),
    line(
      [
        [x - 9, y],
        [x + 9, y],
      ],
      "ink",
      1,
    ),
  ],
  battery: (x, y) => [rect(x - 5, y - 4, 10, 8, "ink", true)],
  "wind-turbine": (x, y) => [
    line(
      [
        [x - 6, y - 6],
        [x + 6, y + 6],
      ],
      "ink",
    ),
    line(
      [
        [x - 6, y + 6],
        [x + 6, y - 6],
      ],
      "ink",
    ),
  ],
  antenna: (x, y) => [
    line(
      [
        [x, y + 7],
        [x, y - 2],
      ],
      "ink",
    ),
    line(
      [
        [x - 6, y - 7],
        [x, y - 2],
        [x + 6, y - 7],
      ],
      "ink",
    ),
  ],
  "weather-mast": (x, y) => [
    line(
      [
        [x, y + 7],
        [x, y - 7],
        [x + 7, y - 4],
        [x, y - 1],
      ],
      "ink",
    ),
  ],
  "water-tank": (x, y) => [circle(x, y, 5, "ink", false)],
  helipad: (x, y) => [circle(x, y, 9, "ink", false), text(x, y, "H", "ink", 12, "center")],
};

/** Name of each symbol in the legend. */
const GLYPH_NAMES: readonly (readonly [ModelName, string])[] = [
  ["tent-lab", "TENTE LABO"],
  ["solar-array", "PANNEAUX SOLAIRES"],
  ["battery", "BATTERIES"],
  ["wind-turbine", "EOLIENNE"],
  ["antenna", "ANTENNE"],
  ["weather-mast", "MAT METEO"],
  ["water-tank", "CITERNE"],
  ["helipad", "HELIPAD"],
];

/** The name of a zone: under it, small, for a zone inside the camp, above it for a larger one, none for the tiniest. */
function zoneLabel(zone: Zone, [x, y]: Dot, r: number): Label[] {
  if (r < TINY_ZONE) {
    return [];
  }
  const small = r < SMALL_ZONE;
  const under = { x, y: y + r + 9, align: "center" } as const;
  const over = { x, y: y - r - 10, align: "center" } as const;
  const left = { x: x - r - 4, y, align: "right" } as const;
  const right = { x: x + r + 4, y, align: "left" } as const;
  const spots = small
    ? [under, over, left, right]
    : [over, under, { x: x - r, y: over.y, align: "left" } as const, { x: x + r, y: over.y, align: "right" } as const];
  return [{ words: shout(zone.label), tone: small ? "dim" : "ink", size: small ? 11 : 16, spots }];
}

function zoneShapes(window: MapWindow): Shape[] {
  return Object.values(ZONES).map((zone) => {
    const [x, y] = projectAt(window, zone.x, zone.z);
    return circle(x, y, zone.radius * window.scale, "dim", false, true);
  });
}

/** The names of the zones whose centre the frame holds, the largest first. */
function zoneLabels(window: MapWindow): Label[] {
  return Object.values(ZONES)
    .filter((zone) => inFrame(window, zone.x, zone.z))
    .sort((a, b) => b.radius - a.radius)
    .flatMap((zone) => zoneLabel(zone, projectAt(window, zone.x, zone.z), zone.radius * window.scale));
}

/** Side of the mark of a view of the canyon to photograph, in pixels. */
const VIEW_MARK = 12;

/** The views of the canyon the drone has yet to photograph whose place the frame holds, where they fall on the canvas. */
function viewsLeft(state: MissionState, window: MapWindow): (readonly [string, Dot])[] {
  return canyonViews(state)
    .filter(({ shot, x, z }) => !shot && inFrame(window, x, z))
    .map((view) => [`PHOTO ${view.label}`, projectAt(window, view.x, view.z)] as const);
}

/** The views of the canyon the drone has yet to photograph: a square, until the photo is taken. */
function viewShapes(state: MissionState, window: MapWindow): Shape[] {
  return viewsLeft(state, window).map(([, [x, y]]) => rect(x - VIEW_MARK / 2, y - VIEW_MARK / 2, VIEW_MARK, VIEW_MARK, "ink", false));
}

function viewLabels(state: MissionState, window: MapWindow): Label[] {
  return viewsLeft(state, window).map(([words, at]) => ({ words, tone: "ink", size: 12, spots: besideSpots(at, VIEW_MARK) }));
}

function campShapes(window: MapWindow): Shape[] {
  return CAMP_LAYOUT.flatMap((placement) => GLYPHS[placement.model]?.(...projectAt(window, placement.x, placement.z)) ?? []);
}

function threatShapes(state: MissionState, window: MapWindow): Shape[] {
  const shapes: Shape[] = [];
  if (state.storm) {
    shapes.push(
      { kind: "hatch", x: FRAME.left, y: FRAME.top, width: FRAME.width, height: FRAME.height, tone: "warning" },
      text(FRAME.left + FRAME.width / 2, FRAME.top + FRAME.height - 70, "TEMPETE DE SABLE", "warning", 18, "center"),
    );
  }
  if (snakeAbout(state)) {
    const [x, y] = projectAt(window, VIPER.x, VIPER.z);
    shapes.push(circle(x, y, 8, "danger", false), circle(x, y, 3, "danger", true));
  }
  return shapes;
}

function snakeLabels(state: MissionState, window: MapWindow): Label[] {
  const shown = snakeAbout(state) && inFrame(window, VIPER.x, VIPER.z);
  return shown ? [{ words: "SERPENT", tone: "danger", size: 13, spots: besideSpots(projectAt(window, VIPER.x, VIPER.z), 12), kept: true }] : [];
}

function trailShape(fix: Fix, window: MapWindow): Shape {
  return line([...fix.trail, [fix.x, fix.z] as const].map(([x, z]) => toMapAt(window, x, z)), "dim", 1);
}

function machineShapes(id: MachineId, fix: Fix, state: MissionState, live: boolean, window: MapWindow): Shape[] {
  const down = state.machines[id].status === "down";
  const tone: MapTone = down ? "danger" : "ink";
  const [x, y] = toMapAt(window, fix.x, fix.z);
  const tip: Dot = [
    Math.round(x + TICK_LENGTH * Math.sin(fix.heading)),
    Math.round(y + TICK_LENGTH * Math.cos(fix.heading)),
  ];
  return [line([[x, y], tip], live ? tone : "dim"), circle(x, y, MARKER_RADIUS, live ? tone : "dim", live)];
}

/** Machines whose markers lie closer than this, in pixels, share one label. */
const NEIGHBOURS = 16;

/** The machines in groups of neighbours on the canvas, each group in the order of MACHINE_IDS. */
function machineGroups(fixes: Fixes, window: MapWindow): (readonly [Dot, MachineId[]])[] {
  const groups: [Dot, MachineId[]][] = [];
  for (const id of MACHINE_IDS) {
    const at = toMapAt(window, fixes[id].x, fixes[id].z);
    const group = groups.find(([first]) => Math.hypot(first[0] - at[0], first[1] - at[1]) < NEIGHBOURS);
    if (group) {
      group[1].push(id);
    } else {
      groups.push([at, [id]]);
    }
  }
  return groups;
}

/**
 * The names of a group of machines side by side, with the time of the last fix of the first once the link is lost, at
 * a corner of its first marker: in the danger tone when one of them is broken down.
 */
function machineLabel([at, ids]: readonly [Dot, MachineId[]], fixes: Fixes, state: MissionState, live: boolean): Label {
  const down = (id: MachineId): boolean => state.machines[id].status === "down";
  const names = ids.map((id) => (down(id) ? `${SHORT_NAMES[id]} PANNE` : SHORT_NAMES[id])).join(" ");
  const tone: MapTone = ids.some(down) ? "danger" : "ink";
  return {
    words: live ? names : `${names} ${formatClock(fixes[ids[0]].minute)}`,
    tone: live ? tone : "dim",
    size: 14,
    spots: cornerSpots(at, 10),
    kept: true,
  };
}

/** Every word written on the ground, the names of the machines first, and the marks they must leave clear. */
function groundLabels(state: MissionState, fixes: Fixes, live: boolean, view: MapView): Shape[] {
  const window = viewWindow(view);
  const labels = [
    ...machineGroups(fixes, window).map((group) => machineLabel(group, fixes, state, live)),
    ...snakeLabels(state, window),
    ...siteLabels(state, view),
    ...viewLabels(state, window),
    ...zoneLabels(window),
  ];
  const marks: Box[] = [
    ...MACHINE_IDS.map((id) => markBox(toMapAt(window, fixes[id].x, fixes[id].z), MARKER_RADIUS + 1)),
    ...viewsLeft(state, window).map(([, at]) => markBox(at, VIEW_MARK / 2 + 1)),
    ...siteMarks(state, view),
  ];
  return placeLabels(labels, marks);
}

/** Where the strip of the link lies, under the frame, right of the scale bar. */
const LINK_STRIP = { left: 196, top: FRAME.top + FRAME.height + 10, height: 24 } as const;

function scaleShapes(live: boolean, scale: MapScale): Shape[] {
  const y = FRAME.top + FRAME.height + 22;
  const end = FRAME.left + Math.round(SCALE_METRES[scale] * WINDOWS[scale].scale);
  const north = FRAME.left + FRAME.width - 20;
  return [
    line(
      [
        [FRAME.left, y - 6],
        [FRAME.left, y],
        [end, y],
        [end, y - 6],
      ],
      "ink",
    ),
    text(end + 8, y - 2, `${SCALE_METRES[scale]} M`, "ink", 14),
    line(
      [
        [north, FRAME.top + 52],
        [north, FRAME.top + 24],
      ],
      "ink",
    ),
    line(
      [
        [north - 6, FRAME.top + 32],
        [north, FRAME.top + 24],
        [north + 6, FRAME.top + 32],
      ],
      "ink",
    ),
    text(north, FRAME.top + 14, "N", "ink", 14, "center"),
    ...(live ? [text(FRAME.left + FRAME.width, y - 2, "LIAISON : EN DIRECT", "ink", 14, "right")] : []),
  ];
}

/**
 * A lost link: a red strip under the frame, out of the map, so that the last positions known stay in sight. The frame
 * itself is outlined in red.
 */
function bannerShapes(): Shape[] {
  const right = FRAME.left + FRAME.width;
  return [
    rect(LINK_STRIP.left, LINK_STRIP.top, right - LINK_STRIP.left, LINK_STRIP.height, "danger", true),
    text((LINK_STRIP.left + right) / 2, LINK_STRIP.top + LINK_STRIP.height / 2, "LIAISON PERDUE · DERNIERES POSITIONS CONNUES", "back", 13, "center"),
  ];
}

/** Rows of the legend: a sample of the symbol, centred on a point, and what it stands for. */
const LEGEND_ROWS: readonly (readonly [(x: number, y: number) => Shape[], string])[] = [
  [(x, y) => [circle(x, y, MARKER_RADIUS, "ink", true)], "EN DIRECT"],
  [(x, y) => [circle(x, y, MARKER_RADIUS, "dim", false)], "DERNIERE POSITION"],
  [(x, y) => [circle(x, y, MARKER_RADIUS, "danger", true)], "EN PANNE"],
  [
    (x, y) => [
      line(
        [
          [x - 8, y + 4],
          [x + 8, y - 4],
        ],
        "dim",
        1,
      ),
    ],
    "TRACE RECENTE",
  ],
  [(x, y) => [rect(x - 6, y - 6, 12, 12, "ink", false)], "PHOTO A PRENDRE"],
  [(x, y) => [circle(x, y, 7, "dim", false, true)], "ZONE"],
  [(x, y) => [circle(x, y, 7, "warning", false)], "SITE DECOUVERT"],
  [(x, y) => [circle(x, y, 7, "danger", false), circle(x, y, 3, "danger", true)], "SERPENT"],
  [(x, y) => [{ kind: "hatch", x: x - 8, y: y - 6, width: 16, height: 12, tone: "warning" }], "TEMPETE"],
  ...GLYPH_NAMES.map(([model, name]): readonly [(x: number, y: number) => Shape[], string] => [
    GLYPHS[model] as (x: number, y: number) => Shape[],
    name,
  ]),
];

function legendShapes(): Shape[] {
  return [
    text(LEGEND.left, LEGEND.top - 30, "LEGENDE", "ink", 16),
    ...LEGEND_ROWS.flatMap(([sample, name], index) => {
      const y = LEGEND.top + index * LEGEND.step;
      return [...sample(LEGEND.left + 10, y), text(LEGEND.left + 28, y, name, "ink", 13)];
    }),
  ];
}

/** The keys of the map of the camp, under its legend. */
const CAMP_KEYS = ["T, MOLETTE : TERRITOIRE", "SOURIS : DEPLACER LA CARTE"];

/**
 * Everything the map TV draws, back to front, for the mission as it stands, the last fixes of the machines and the
 * view picked: the relief, the territory not explored yet in the dark, the zones, the camp, the views of the canyon
 * to photograph, the sites discovered, the itinerary of the mule, the threats, the machines live or as last known, all
 * inside the frame, then their names clear of each other, the scale, and the legend on the map of the camp or the
 * sites and the expedition of the mule on the map of the territory.
 */
export function mapShapes(state: MissionState, fixes: Fixes, view: MapView = CAMP_VIEW): Shape[] {
  const { scale } = view;
  const window = viewWindow(view);
  const live = linkUp(state);
  const clock = `JOUR ${state.day} / ${RAID_DAYS}  ${formatClock(state.minute)}`;
  return [
    rect(0, 0, MAP_SIZE.width, MAP_SIZE.height, "back", true),
    rect(0, 0, MAP_SIZE.width, 40, "ink", true),
    text(FRAME.left, 20, TITLES[scale], "back", 22),
    text(MAP_SIZE.width - FRAME.left, 20, clock, "back", 22, "right"),
    ...reliefShapes(scale, view.pan),
    ...fogShapes(state, window),
    { kind: "clip", x: FRAME.left, y: FRAME.top, width: FRAME.width, height: FRAME.height, tone: "back" },
    ...zoneShapes(window),
    ...viewShapes(state, window),
    ...(scale === "camp" ? campShapes(window) : []),
    ...siteShapes(state, view),
    ...routeShapes(state, view),
    ...threatShapes(state, window),
    ...MACHINE_IDS.map((id) => trailShape(fixes[id], window)),
    ...MACHINE_IDS.flatMap((id) => machineShapes(id, fixes[id], state, live, window)),
    ...groundLabels(state, fixes, live, view),
    { kind: "unclip", tone: "back" },
    rect(FRAME.left, FRAME.top, FRAME.width, FRAME.height, live ? "dim" : "danger", false),
    ...scaleShapes(live, scale),
    ...(live ? [] : bannerShapes()),
    ...(scale === "camp"
      ? [...legendShapes(), ...CAMP_KEYS.map((words, rank) => text(LEGEND.left, 558 + rank * 18, words, "ink", 13))]
      : panelShapes(state, view)),
  ];
}
