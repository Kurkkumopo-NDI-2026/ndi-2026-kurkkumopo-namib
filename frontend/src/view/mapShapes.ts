import { MACHINE_IDS, type MachineId, type MissionState, RAID_DAYS } from "../game/state";
import { CELL_SIZE, DUNE_CELLS, surveyCells } from "../game/survey";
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
  line,
  MAP_SIZE,
  type MapScale,
  type MapTone,
  rect,
  type Shape,
  text,
  toMapAt,
  WINDOWS,
} from "./mapDraw";
import { fogShapes, panelShapes, routeShapes, siteShapes } from "./mapTerritory";
import { shout } from "./pages";

export type { Dot, MapScale, MapTone, Shape } from "./mapDraw";
export { MAP_SIZE } from "./mapDraw";

/** What the map TV shows: at which scale, and which of the sites discovered is picked in the side panel. */
export interface MapView {
  readonly scale: MapScale;
  /** Rank of the picked site among the sites discovered, in the order they were. */
  readonly selected: number;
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

function zoneName(zone: Zone, state: MissionState): string {
  const name = shout(zone.label);
  if (zone.id !== "dune7") {
    return name;
  }
  return `${name}  ${state.survey.mapped.length} / ${DUNE_CELLS.length}`;
}

function zoneLabel(zone: Zone, state: MissionState, at: Dot, r: number): Shape[] {
  if (r < TINY_ZONE) {
    return [];
  }
  return r < SMALL_ZONE
    ? [text(at[0], at[1] + r + 9, zoneName(zone, state), "dim", 11, "center")]
    : [text(at[0], at[1] - r - 10, zoneName(zone, state), "ink", 16, "center")];
}

function zoneShapes(state: MissionState, scale: MapScale): Shape[] {
  return Object.values(ZONES).flatMap((zone) => {
    const at = toMapAt(scale, zone.x, zone.z);
    const r = zone.radius * WINDOWS[scale].scale;
    return [circle(at[0], at[1], r, "dim", false, true), ...zoneLabel(zone, state, at, r)];
  });
}

function cellShapes(state: MissionState, scale: MapScale): Shape[] {
  const side = Math.max(1, Math.round(CELL_SIZE * WINDOWS[scale].scale - 2));
  return surveyCells(state).map((cell) => {
    const [x, y] = toMapAt(scale, cell.x - CELL_SIZE / 2, cell.z - CELL_SIZE / 2);
    return rect(x + 1, y + 1, side, side, "dim", cell.mapped);
  });
}

function campShapes(): Shape[] {
  return CAMP_LAYOUT.flatMap((placement) => GLYPHS[placement.model]?.(...toMap(placement.x, placement.z)) ?? []);
}

function threatShapes(state: MissionState, scale: MapScale): Shape[] {
  const shapes: Shape[] = [];
  if (state.storm) {
    shapes.push(
      { kind: "hatch", x: FRAME.left, y: FRAME.top, width: FRAME.width, height: FRAME.height, tone: "warning" },
      text(FRAME.left + FRAME.width / 2, FRAME.top + FRAME.height - 70, "TEMPETE DE SABLE", "warning", 18, "center"),
    );
  }
  if (snakeAbout(state)) {
    const [x, y] = toMapAt(scale, VIPER.x, VIPER.z);
    shapes.push(circle(x, y, 8, "danger", false), circle(x, y, 3, "danger", true), text(x + 12, y, "SERPENT", "danger", 13));
  }
  return shapes;
}

function trailShape(fix: Fix, scale: MapScale): Shape {
  return line([...fix.trail, [fix.x, fix.z] as const].map(([x, z]) => toMapAt(scale, x, z)), "dim", 1);
}

function machineShapes(id: MachineId, fix: Fix, state: MissionState, live: boolean, scale: MapScale): Shape[] {
  const down = state.machines[id].status === "down";
  const tone: MapTone = down ? "danger" : "ink";
  const [x, y] = toMapAt(scale, fix.x, fix.z);
  const tip: Dot = [
    Math.round(x + TICK_LENGTH * Math.sin(fix.heading)),
    Math.round(y + TICK_LENGTH * Math.cos(fix.heading)),
  ];
  const name = down ? `${SHORT_NAMES[id]} PANNE` : SHORT_NAMES[id];
  return [
    line([[x, y], tip], live ? tone : "dim"),
    circle(x, y, MARKER_RADIUS, live ? tone : "dim", live),
    text(x + 10, y - 10, name, live ? tone : "dim", 14),
    ...(live ? [] : [text(x + 10, y + 8, formatClock(fix.minute), "dim", 12)]),
  ];
}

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

/** The banner of a lost link lies across the foot of the frame, clear of the zones and of the hints of the visor. */
function bannerShapes(): Shape[] {
  const y = FRAME.top + FRAME.height - 44;
  return [
    rect(FRAME.left + 8, y, FRAME.width - 16, 36, "danger", true),
    text(FRAME.left + FRAME.width / 2, y + 18, "LIAISON PERDUE · DERNIERES POSITIONS CONNUES", "back", 18, "center"),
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
  [(x, y) => [rect(x - 6, y - 6, 12, 12, "dim", true)], "CASE CARTOGRAPHIEE"],
  [(x, y) => [rect(x - 6, y - 6, 12, 12, "dim", false)], "CASE A CARTOGRAPHIER"],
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

/**
 * Everything the map TV draws, back to front, for the mission as it stands, the last fixes of the machines and the
 * view picked: the relief, the territory not explored yet in the dark, the zones, the camp, the cells of Dune 7, the
 * sites discovered, the itinerary of the mule, the threats, the machines live or as last known, the scale, and the
 * legend on the map of the camp or the sites and the expedition of the mule on the map of the territory.
 */
export function mapShapes(state: MissionState, fixes: Fixes, view: MapView = CAMP_VIEW): Shape[] {
  const { scale } = view;
  const live = linkUp(state);
  const clock = `JOUR ${state.day} / ${RAID_DAYS}  ${formatClock(state.minute)}`;
  return [
    rect(0, 0, MAP_SIZE.width, MAP_SIZE.height, "back", true),
    rect(0, 0, MAP_SIZE.width, 40, "ink", true),
    text(FRAME.left, 20, TITLES[scale], "back", 22),
    text(MAP_SIZE.width - FRAME.left, 20, clock, "back", 22, "right"),
    { kind: "relief", scale, x: FRAME.left, y: FRAME.top, width: FRAME.width, height: FRAME.height, tone: "back" },
    ...fogShapes(state, scale),
    rect(FRAME.left, FRAME.top, FRAME.width, FRAME.height, "dim", false),
    ...cellShapes(state, scale),
    ...zoneShapes(state, scale),
    ...(scale === "camp" ? campShapes() : []),
    ...siteShapes(state, view),
    ...routeShapes(state, view),
    ...threatShapes(state, scale),
    ...MACHINE_IDS.map((id) => trailShape(fixes[id], scale)),
    ...MACHINE_IDS.flatMap((id) => machineShapes(id, fixes[id], state, live, scale)),
    ...scaleShapes(live, scale),
    ...(live ? [] : bannerShapes()),
    ...(scale === "camp" ? [...legendShapes(), text(LEGEND.left, 576, "T : ECHELLE TERRITOIRE", "ink", 13)] : panelShapes(state, view)),
  ];
}
