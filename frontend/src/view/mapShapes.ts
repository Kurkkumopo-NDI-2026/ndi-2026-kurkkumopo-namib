import { MACHINE_IDS, type MachineId, type MissionState, RAID_DAYS } from "../game/state";
import { CELL_SIZE, DUNE_CELLS, surveyCells } from "../game/survey";
import { type Zone, ZONES } from "../game/zones";
import { CAMP_LAYOUT, type ModelName } from "../scene/assets";
import { snakeAbout } from "../scene/campLook";
import { VIPER } from "../scene/outdoor";
import { type Fix, type Fixes, linkUp } from "./mapFixes";
import { formatClock } from "./hud";
import { shout } from "./pages";

/** The map is drawn for a 4:3 tube, sharper than the text pages so that it reads in full view. */
export const MAP_SIZE = { width: 800, height: 600 } as const;

/** Ink of a shape: the phosphor, its dim shade, the tones of a warning and of a danger, or the dark of the tube. */
export type MapTone = "ink" | "dim" | "warning" | "danger" | "back";

/** A point of the canvas, in pixels. */
export type Dot = readonly [number, number];

/** What the map is drawn with, in pixels of the canvas. */
export type Shape =
  | {
      readonly kind: "rect";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
      readonly fill: boolean;
    }
  | {
      readonly kind: "circle";
      readonly x: number;
      readonly y: number;
      readonly r: number;
      readonly tone: MapTone;
      readonly fill: boolean;
      readonly dashed: boolean;
    }
  | { readonly kind: "line"; readonly points: readonly Dot[]; readonly tone: MapTone; readonly width: number }
  | {
      readonly kind: "text";
      readonly x: number;
      readonly y: number;
      readonly text: string;
      readonly tone: MapTone;
      readonly size: number;
      readonly align: "left" | "center" | "right";
    }
  | {
      readonly kind: "hatch";
      readonly x: number;
      readonly y: number;
      readonly width: number;
      readonly height: number;
      readonly tone: MapTone;
    };

/**
 * The window of the ground the map shows, top-down: east (+X, where the sun rises) to the right, north (-Z) up.
 * It holds every zone and the routes around the camp, at a scale that keeps the camp from being a dot.
 */
const FRAME = { left: 16, top: 52, width: 540, height: 448 } as const;
const WINDOW = { minX: -62, minZ: -58 } as const;
/** Pixels per metre. */
const SCALE = 4;
/** Zones smaller than this radius, in metres, lie inside the camp: their name goes under them, small. */
const SMALL_ZONE = 8;
/** Length of the scale bar, in metres. */
const SCALE_METRES = 20;
const LEGEND = { left: 572, top: 96, step: 24 } as const;
/** Short names of the machines, as on the hologram captions. */
export const SHORT_NAMES: Readonly<Record<MachineId, string>> = { mule: "MULE", scout: "CH2019", drone1: "D1", drone2: "D2" };
const MARKER_RADIUS = 6;
const TICK_LENGTH = 14;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Where a point of the ground falls on the map, kept inside the frame so that a machine far out stays in sight. */
export function toMap(x: number, z: number): Dot {
  return [
    Math.round(clamp(FRAME.left + (x - WINDOW.minX) * SCALE, FRAME.left, FRAME.left + FRAME.width)),
    Math.round(clamp(FRAME.top + (z - WINDOW.minZ) * SCALE, FRAME.top, FRAME.top + FRAME.height)),
  ];
}

const rect = (x: number, y: number, width: number, height: number, tone: MapTone, fill: boolean): Shape => ({
  kind: "rect",
  x,
  y,
  width,
  height,
  tone,
  fill,
});

const circle = (x: number, y: number, r: number, tone: MapTone, fill: boolean, dashed = false): Shape => ({
  kind: "circle",
  x,
  y,
  r,
  tone,
  fill,
  dashed,
});

const line = (points: readonly Dot[], tone: MapTone, width = 2): Shape => ({ kind: "line", points, tone, width });

const text = (
  x: number,
  y: number,
  words: string,
  tone: MapTone,
  size: number,
  align: "left" | "center" | "right" = "left",
): Shape => ({ kind: "text", x, y, text: words, tone, size, align });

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

function zoneShapes(state: MissionState): Shape[] {
  return Object.values(ZONES).flatMap((zone) => {
    const [x, y] = toMap(zone.x, zone.z);
    const r = zone.radius * SCALE;
    const small = zone.radius < SMALL_ZONE;
    const label = small
      ? text(x, y + r + 9, zoneName(zone, state), "dim", 11, "center")
      : text(x, y - r - 10, zoneName(zone, state), "ink", 16, "center");
    return [circle(x, y, r, "dim", false, true), label];
  });
}

function cellShapes(state: MissionState): Shape[] {
  const side = CELL_SIZE * SCALE - 2;
  return surveyCells(state).map((cell) => {
    const [x, y] = toMap(cell.x - CELL_SIZE / 2, cell.z - CELL_SIZE / 2);
    return rect(x + 1, y + 1, side, side, "dim", cell.mapped);
  });
}

function campShapes(): Shape[] {
  return CAMP_LAYOUT.flatMap((placement) => GLYPHS[placement.model]?.(...toMap(placement.x, placement.z)) ?? []);
}

function threatShapes(state: MissionState): Shape[] {
  const shapes: Shape[] = [];
  if (state.storm) {
    shapes.push(
      { kind: "hatch", x: FRAME.left, y: FRAME.top, width: FRAME.width, height: FRAME.height, tone: "warning" },
      text(FRAME.left + FRAME.width / 2, FRAME.top + FRAME.height - 70, "TEMPETE DE SABLE", "warning", 18, "center"),
    );
  }
  if (snakeAbout(state)) {
    const [x, y] = toMap(VIPER.x, VIPER.z);
    shapes.push(circle(x, y, 8, "danger", false), circle(x, y, 3, "danger", true), text(x + 12, y, "SERPENT", "danger", 13));
  }
  return shapes;
}

function trailShape(fix: Fix): Shape {
  return line([...fix.trail, [fix.x, fix.z] as const].map(([x, z]) => toMap(x, z)), "dim", 1);
}

function machineShapes(id: MachineId, fix: Fix, state: MissionState, live: boolean): Shape[] {
  const down = state.machines[id].status === "down";
  const tone: MapTone = down ? "danger" : "ink";
  const [x, y] = toMap(fix.x, fix.z);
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

function scaleShapes(live: boolean): Shape[] {
  const y = FRAME.top + FRAME.height + 22;
  const end = FRAME.left + SCALE_METRES * SCALE;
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
    text(end + 8, y - 2, `${SCALE_METRES} M`, "ink", 14),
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
 * Everything the map TV draws, back to front, for the mission as it stands and the last fixes of the machines:
 * the zones, the camp, the cells of Dune 7, the threats, the machines live or as last known, the scale and the legend.
 */
export function mapShapes(state: MissionState, fixes: Fixes): Shape[] {
  const live = linkUp(state);
  const clock = `JOUR ${state.day} / ${RAID_DAYS}  ${formatClock(state.minute)}`;
  return [
    rect(0, 0, MAP_SIZE.width, MAP_SIZE.height, "back", true),
    rect(0, 0, MAP_SIZE.width, 40, "ink", true),
    text(FRAME.left, 20, "CARTE DU RAID", "back", 22),
    text(MAP_SIZE.width - FRAME.left, 20, clock, "back", 22, "right"),
    rect(FRAME.left, FRAME.top, FRAME.width, FRAME.height, "dim", false),
    ...cellShapes(state),
    ...zoneShapes(state),
    ...campShapes(),
    ...threatShapes(state),
    ...MACHINE_IDS.map((id) => trailShape(fixes[id])),
    ...MACHINE_IDS.flatMap((id) => machineShapes(id, fixes[id], state, live)),
    ...scaleShapes(live),
    ...(live ? [] : bannerShapes()),
    ...legendShapes(),
  ];
}
