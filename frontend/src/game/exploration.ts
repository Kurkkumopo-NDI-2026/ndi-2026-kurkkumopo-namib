import type { Point } from "./relief";
import type { SiteId } from "./sites";
import { PLAY_AREA, ZONES } from "./zones";

/** Side of a cell of the grid of the territory, in metres: what the map TV reveals at once. */
export const TERRITORY_CELL = 25;
const COLUMNS = Math.round((PLAY_AREA.maxX - PLAY_AREA.minX) / TERRITORY_CELL);
const ROWS = Math.round((PLAY_AREA.maxZ - PLAY_AREA.minZ) / TERRITORY_CELL);

/** Centre of a cell of the territory, in the frame of the zones. */
export interface TerritoryCell {
  readonly x: number;
  readonly z: number;
}

/** The cells of the territory, row after row from the north-west corner: their index is the one kept as explored. */
export const TERRITORY_CELLS: readonly TerritoryCell[] = Array.from({ length: COLUMNS * ROWS }, (_, index) => ({
  x: PLAY_AREA.minX + ((index % COLUMNS) + 0.5) * TERRITORY_CELL,
  z: PLAY_AREA.minZ + (Math.floor(index / COLUMNS) + 0.5) * TERRITORY_CELL,
}));

/** A site found by the survey drone, and when. */
export interface Discovery {
  readonly site: SiteId;
  readonly day: number;
  readonly minute: number;
}

/** A trip of the mule to a site and back, along an itinerary the rules planned. */
export interface Expedition {
  readonly site: SiteId;
  /** The way out, from the camp to the site, as a broken line: the way back is the same, reversed. */
  readonly path: readonly Point[];
  /** Length of the way out, in metres. */
  readonly length: number;
  /** Metres driven since the camp, out and back: the trip is over at twice its length. */
  readonly travelled: number;
}

/** What is known of the territory around the camp. */
export interface Exploration {
  /** Indices of the cells of the territory seen so far, in ascending order. */
  readonly explored: readonly number[];
  /** Sites discovered, in the order they were. */
  readonly found: readonly Discovery[];
  /** Sites whose one-off haul the mule has brought back. */
  readonly hauled: readonly SiteId[];
  /** The trip of the mule under way, if any. */
  readonly expedition: Expedition | null;
}

/** Cells of the territory within a radius of a point, a cell counting once its centre is in. */
export function cellsWithin(x: number, z: number, radius: number): number[] {
  // A plain loop: the survey drone asks on every tick, flatMap built one array per cell and Math.hypot is slow.
  const cells: number[] = [];
  const reach = radius * radius;
  TERRITORY_CELLS.forEach((cell, index) => {
    if ((cell.x - x) ** 2 + (cell.z - z) ** 2 <= reach) {
      cells.push(index);
    }
  });
  return cells;
}

/** Known from the start: the camp and the two zones of the raid, with the sand around them. */
const KNOWN_MARGIN = TERRITORY_CELL;

function startExplored(): number[] {
  const known = [ZONES.camp, ZONES.dune7, ZONES.sampling].flatMap((zone) =>
    cellsWithin(zone.x, zone.z, zone.radius + KNOWN_MARGIN),
  );
  return [...new Set(known)].sort((a, b) => a - b);
}

/** The territory as the raid starts: only the camp and the zones known, no site found, the mule at home. */
export function startExploration(): Exploration {
  return { explored: startExplored(), found: [], hauled: [], expedition: null };
}
