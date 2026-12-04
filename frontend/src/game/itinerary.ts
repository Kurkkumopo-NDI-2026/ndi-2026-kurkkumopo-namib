import { type Ground, groundAt, pathLength, type Point } from "./relief";
import { type SiteId, SITES } from "./sites";
import { PLAY_AREA } from "./zones";

/** Side of a cell of the grid the itineraries are searched on, in metres. */
export const GRID_STEP = 8;
/** Metres between the points of a stretch checked for the ground it crosses: less than the narrowest wall. */
const SAMPLE_STEP = 2;
/** Where the mule leaves the camp: between the tent and the weather mast. */
export const MULE_GATE: Point = [5, 9];

/**
 * What a metre of each kind of ground costs the mule, against a metre of camp: soft sand slows it, the salt pan is
 * fast, the crevasses are to be avoided. The walls of the canyon and the massif cannot be crossed.
 */
const GROUND_COSTS: Readonly<Record<Ground, number>> = {
  camp: 1,
  dunes: 1.3,
  rock: 1,
  canyonBed: 1,
  salt: 0.9,
  crevasses: 6,
  canyonWall: Infinity,
  massif: Infinity,
};
const CHEAPEST = Math.min(...Object.values(GROUND_COSTS));

/** What it costs to cross a metre of ground at a point, Infinity where the mule cannot go. */
export function costAt(x: number, z: number): number {
  return GROUND_COSTS[groundAt(x, z)];
}

const COLUMNS = Math.floor((PLAY_AREA.maxX - PLAY_AREA.minX) / GRID_STEP) + 1;
const NODES = COLUMNS * COLUMNS;
const NEIGHBOURS: readonly Point[] = [
  [1, 0],
  [-1, 0],
  [0, 1],
  [0, -1],
  [1, 1],
  [1, -1],
  [-1, 1],
  [-1, -1],
];

/** The point of the ground of a node of the grid. */
export function nodePoint(node: number): Point {
  return [PLAY_AREA.minX + (node % COLUMNS) * GRID_STEP, PLAY_AREA.minZ + Math.floor(node / COLUMNS) * GRID_STEP];
}

/** The node nearest to a point of the ground. */
export function nearestNode(x: number, z: number): number {
  const column = Math.min(COLUMNS - 1, Math.max(0, Math.round((x - PLAY_AREA.minX) / GRID_STEP)));
  const row = Math.min(COLUMNS - 1, Math.max(0, Math.round((z - PLAY_AREA.minZ) / GRID_STEP)));
  return row * COLUMNS + column;
}

/** The points every SAMPLE_STEP metres along a stretch, its ends included. */
function samples(from: Point, to: Point): Point[] {
  const count = Math.max(1, Math.ceil(Math.hypot(to[0] - from[0], to[1] - from[1]) / SAMPLE_STEP));
  return Array.from({ length: count + 1 }, (_, rank): Point => {
    const share = rank / count;
    return [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share];
  });
}

/** The highest cost of the ground along a stretch: Infinity when it crosses a wall. */
function worstCost(from: Point, to: Point): number {
  return Math.max(...samples(from, to).map(([x, z]) => costAt(x, z)));
}

/** The kinds of ground a broken line crosses, in the order it meets them. */
export function groundsAlong(path: readonly Point[]): readonly Ground[] {
  const grounds = path.slice(1).flatMap((to, rank) => samples(path[rank], to).map(([x, z]) => groundAt(x, z)));
  return [...new Set(grounds)];
}

function neighbours(node: number): number[] {
  const column = node % COLUMNS;
  const row = Math.floor(node / COLUMNS);
  return NEIGHBOURS.flatMap(([dx, dz]) => {
    const [x, z] = [column + dx, row + dz];
    return x >= 0 && x < COLUMNS && z >= 0 && z < COLUMNS ? [z * COLUMNS + x] : [];
  });
}

/** What it costs to drive from a node to its neighbour: the distance, weighed by the worst ground in between. */
function stepCost(from: number, to: number): number {
  const [a, b] = [nodePoint(from), nodePoint(to)];
  return Math.hypot(b[0] - a[0], b[1] - a[1]) * worstCost(a, b);
}

/** The open node with the lowest estimate, or -1 once none is left. */
function cheapestOpen(open: ReadonlySet<number>, estimate: Float64Array): number {
  let best = -1;
  for (const node of open) {
    if (best < 0 || estimate[node] < estimate[best]) {
      best = node;
    }
  }
  return best;
}

function walkBack(cameFrom: Int32Array, goal: number): number[] {
  const nodes = [goal];
  while (cameFrom[nodes[0]] >= 0) {
    nodes.unshift(cameFrom[nodes[0]]);
  }
  return nodes;
}

/** Search state of A*: the best cost found to each node, its estimate to the goal, and where it was reached from. */
interface Search {
  readonly cost: Float64Array;
  readonly estimate: Float64Array;
  readonly cameFrom: Int32Array;
  readonly open: Set<number>;
}

function relax(search: Search, node: number, goal: number): void {
  const [gx, gz] = nodePoint(goal);
  for (const next of neighbours(node)) {
    const cost = search.cost[node] + stepCost(node, next);
    if (cost < search.cost[next]) {
      const [x, z] = nodePoint(next);
      search.cost[next] = cost;
      search.estimate[next] = cost + Math.hypot(gx - x, gz - z) * CHEAPEST;
      search.cameFrom[next] = node;
      search.open.add(next);
    }
  }
}

/** The cheapest chain of nodes from one node to another by A*, or null when the goal cannot be reached. */
export function searchNodes(start: number, goal: number): number[] | null {
  const search: Search = {
    cost: new Float64Array(NODES).fill(Infinity),
    estimate: new Float64Array(NODES).fill(Infinity),
    cameFrom: new Int32Array(NODES).fill(-1),
    open: new Set([start]),
  };
  search.cost[start] = 0;
  for (let node = start; node >= 0; node = cheapestOpen(search.open, search.estimate)) {
    if (node === goal) {
      return walkBack(search.cameFrom, goal);
    }
    search.open.delete(node);
    relax(search, node, goal);
  }
  return null;
}

/**
 * Straightens a broken line: from each point, straight on to the farthest one further on that a straight stretch
 * reaches over no worse ground than the line took between them.
 */
export function straighten(points: readonly Point[]): Point[] {
  const kept: Point[] = [points[0]];
  let from = 0;
  while (from < points.length - 1) {
    let to = points.length - 1;
    while (to > from + 1 && worstCost(points[from], points[to]) > worstAlong(points, from, to)) {
      to -= 1;
    }
    kept.push(points[to]);
    from = to;
  }
  return kept;
}

function worstAlong(points: readonly Point[], from: number, to: number): number {
  return Math.max(...points.slice(from + 1, to + 1).map((point, rank) => worstCost(points[from + rank], point)));
}

/** The node where the mule stops at a site: the passable one nearest its centre, within its radius, or -1. */
function arrival(site: SiteId): number {
  const { x, z, radius } = SITES[site];
  const reach = Math.ceil(radius / GRID_STEP);
  const centre = nearestNode(x, z);
  let best = -1;
  let bestGap = Infinity;
  for (let dz = -reach; dz <= reach; dz += 1) {
    for (let dx = -reach; dx <= reach; dx += 1) {
      const node = centre + dz * COLUMNS + dx;
      const [nx, nz] = nodePoint(node);
      const gap = Math.hypot(nx - x, nz - z);
      if (gap <= radius && gap < bestGap && Number.isFinite(costAt(nx, nz))) {
        best = node;
        bestGap = gap;
      }
    }
  }
  return best;
}

/** The way of the mule from the camp to a site: a broken line on passable ground, and its length in metres. */
export interface Itinerary {
  readonly path: readonly Point[];
  readonly length: number;
}

function planItinerary(site: SiteId): Itinerary | null {
  const goal = arrival(site);
  const nodes = goal < 0 ? null : searchNodes(nearestNode(...MULE_GATE), goal);
  if (!nodes) {
    return null;
  }
  const path = straighten([MULE_GATE, ...nodes.slice(1).map(nodePoint)]);
  return { path, length: pathLength(path) };
}

const PLANNED = new Map<SiteId, Itinerary | null>();

/**
 * The itinerary of the mule from the camp to a site, or null when no way leads there: the cheapest on a grid of
 * GRID_STEP metres, round the walls of the canyon and the cliffs of the massif, around the crevasses when it can,
 * then straightened. The territory never changes, so that each one is searched once.
 */
export function itineraryTo(site: SiteId): Itinerary | null {
  if (!PLANNED.has(site)) {
    PLANNED.set(site, planItinerary(site));
  }
  return PLANNED.get(site) ?? null;
}
