import { type Dot, FRAME, type MapTone, rect, type Shape, text } from "./mapDraw";

/** Where a label may be written: the point its text is anchored on, and how it is aligned there. */
export interface Spot {
  readonly x: number;
  readonly y: number;
  readonly align: "left" | "center" | "right";
}

/** A word on the map, with the spots it may take, the best first. */
export interface Label {
  readonly words: string;
  readonly tone: MapTone;
  readonly size: number;
  readonly spots: readonly Spot[];
  /** Written even when every spot is taken, at its first: the name of a machine is never dropped. */
  readonly kept?: boolean;
}

/** A rectangle of the canvas: left, top, right, bottom. */
export type Box = readonly [number, number, number, number];

/** Width of a character of the bold monospace of the tube, in parts of its size. */
const CHARACTER = 0.6;
/** Dark margin around a label, in pixels, so that it reads over the relief and the lines under it. */
const PAD = 2;

/** The box a text takes on the canvas, its dark margin included. */
export function textBox(words: string, size: number, { x, y, align }: Spot): Box {
  const width = Math.ceil(words.length * size * CHARACTER);
  const left = { left: x, center: x - width / 2, right: x - width }[align];
  return [left - PAD, y - size / 2 - PAD, left + width + PAD, y + size / 2 + PAD];
}

/** The box of a mark of the map drawn round a point, some pixels to each side. */
export function markBox([x, y]: Dot, reach: number): Box {
  return [x - reach, y - reach, x + reach, y + reach];
}

function overlaps(a: Box, b: Box): boolean {
  return a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
}

function inside(box: Box, bounds: Box): boolean {
  return box[0] >= bounds[0] && box[1] >= bounds[1] && box[2] <= bounds[2] && box[3] <= bounds[3];
}

const FRAME_BOX: Box = [FRAME.left, FRAME.top, FRAME.left + FRAME.width, FRAME.top + FRAME.height];

/**
 * Writes the labels of the map, the most important first, each on a dark plate, at the first of its spots that stays
 * in the frame and covers neither a label already written nor a mark. A label with no such spot is left out, unless
 * it is kept: then it takes its first spot in the frame, or its first spot at all.
 */
export function placeLabels(labels: readonly Label[], marks: readonly Box[], bounds: Box = FRAME_BOX): Shape[] {
  const taken: Box[] = [...marks];
  return labels.flatMap((label) => {
    const boxes = label.spots.map((spot) => [spot, textBox(label.words, label.size, spot)] as const);
    const fitting = boxes.filter(([, box]) => inside(box, bounds));
    const free = fitting.find(([, box]) => !taken.some((other) => overlaps(box, other)));
    const chosen = free ?? (label.kept ? (fitting[0] ?? boxes[0]) : undefined);
    if (!chosen) {
      return [];
    }
    const [spot, box] = chosen;
    taken.push(box);
    return [
      rect(box[0], box[1], box[2] - box[0], box[3] - box[1], "back", true),
      text(spot.x, spot.y, label.words, label.tone, label.size, spot.align),
    ];
  });
}

/** Spots round a point some pixels away, right first, then left, above and below, a little further for the height of the text. */
export function besideSpots([x, y]: Dot, gap: number): Spot[] {
  return [
    { x: x + gap, y, align: "left" },
    { x: x - gap, y, align: "right" },
    { x, y: y - gap - 4, align: "center" },
    { x, y: y + gap + 4, align: "center" },
  ];
}

/** Spots at the corners round a point, some pixels away: up right first, then down right, up left, down left. */
export function cornerSpots([x, y]: Dot, gap: number): Spot[] {
  return [
    { x: x + gap, y: y - gap, align: "left" },
    { x: x + gap, y: y + gap, align: "left" },
    { x: x - gap, y: y - gap, align: "right" },
    { x: x - gap, y: y + gap, align: "right" },
  ];
}
