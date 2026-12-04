import { type Dot, MAP_SIZE, type MapTone, type Shape } from "../view/mapShapes";

export interface MapArea {
  readonly left: number;
  readonly top: number;
  readonly width: number;
  readonly height: number;
}

export const WHOLE_MAP: MapArea = { left: 0, top: 0, ...MAP_SIZE };
import type { Canvas } from "./canvas";
import { foreground, type Box } from "./monitor";

type ShapeOf<K extends Shape["kind"]> = Extract<Shape, { kind: K }>;

const TONES: Readonly<Record<MapTone, number>> = { ink: 84, dim: 29, warning: 215, danger: 203, back: 16 };
const WIDE_FILL = 3;
const THICK_LINE = 3;

class MapPen {
  private readonly scaleX: number;
  private readonly scaleY: number;

  constructor(
    private readonly canvas: Canvas,
    private readonly box: Box,
    private readonly area: MapArea,
  ) {
    this.scaleX = area.width / box.width;
    this.scaleY = area.height / box.height;
  }

  column(x: number): number {
    return Math.floor((x - this.area.left) / this.scaleX);
  }

  row(y: number): number {
    return Math.floor((y - this.area.top) / this.scaleY);
  }

  isFlat(height: number): boolean {
    return height <= this.scaleY;
  }

  isSmall(radius: number): boolean {
    return radius < this.scaleX;
  }

  steps(from: Dot, to: Dot): number {
    const across = Math.abs(to[0] - from[0]) / this.scaleX;
    const down = Math.abs(to[1] - from[1]) / this.scaleY;
    return Math.max(1, Math.ceil(Math.max(across, down) * 2));
  }

  mark(column: number, row: number, char: string, style: string): void {
    if (column >= 0 && column < this.box.width && row >= 0 && row < this.box.height) {
      this.canvas.write(this.box.x + column, this.box.y + row, char, style);
    }
  }
}

export function drawMap(canvas: Canvas, box: Box, shapes: readonly Shape[], area: MapArea = WHOLE_MAP): void {
  const pen = new MapPen(canvas, box, area);
  for (const shape of shapes) {
    drawShape(pen, shape);
  }
  drawTexts(pen, shapes.filter((shape): shape is ShapeOf<"text"> => shape.kind === "text"));
}

function drawShape(pen: MapPen, shape: Shape): void {
  switch (shape.kind) {
    case "rect":
      return drawRect(pen, shape);
    case "circle":
      return drawCircle(pen, shape);
    case "line":
      return drawLine(pen, shape);
    case "hatch":
      return drawHatch(pen, shape);
    default:
      return undefined;
  }
}

function ink(tone: MapTone): string {
  return foreground(TONES[tone]);
}

function drawRect(pen: MapPen, shape: ShapeOf<"rect">): void {
  const left = pen.column(shape.x);
  const top = pen.row(shape.y);
  const right = pen.column(shape.x + shape.width - 1);
  const bottom = pen.row(shape.y + shape.height - 1);
  if (shape.fill && shape.tone === "back") {
    fillArea(pen, left, top, right, bottom, " ", "");
  } else if (pen.isFlat(shape.height)) {
    const row = pen.row(shape.y + shape.height / 2);
    fillArea(pen, left, row, Math.max(left, right - 1), row, shape.fill ? "▓" : "░", ink(shape.tone));
  } else if (shape.fill && right - left > WIDE_FILL) {
    fillArea(pen, left, top, right, bottom, " ", `48;5;${TONES[shape.tone]}`);
  } else if (shape.fill) {
    pen.mark(pen.column(shape.x + shape.width / 2), pen.row(shape.y + shape.height / 2), "■", ink(shape.tone));
  } else {
    outline(pen, left, top, right, bottom, ink(shape.tone));
  }
}

function fillArea(pen: MapPen, left: number, top: number, right: number, bottom: number, char: string, style: string): void {
  for (let row = top; row <= bottom; row += 1) {
    for (let column = left; column <= right; column += 1) {
      pen.mark(column, row, char, style);
    }
  }
}

function outline(pen: MapPen, left: number, top: number, right: number, bottom: number, style: string): void {
  fillArea(pen, left, top, right, top, "─", style);
  fillArea(pen, left, bottom, right, bottom, "─", style);
  fillArea(pen, left, top, left, bottom, "│", style);
  fillArea(pen, right, top, right, bottom, "│", style);
  pen.mark(left, top, "┌", style);
  pen.mark(right, top, "┐", style);
  pen.mark(left, bottom, "└", style);
  pen.mark(right, bottom, "┘", style);
}

function drawCircle(pen: MapPen, shape: ShapeOf<"circle">): void {
  if (pen.isSmall(shape.r)) {
    pen.mark(pen.column(shape.x), pen.row(shape.y), shape.fill ? "●" : "○", ink(shape.tone));
    return;
  }
  const steps = Math.ceil((2 * Math.PI * shape.r) / 6);
  for (let step = 0; step < steps; step += 1) {
    const angle = (2 * Math.PI * step) / steps;
    const column = pen.column(shape.x + Math.cos(angle) * shape.r);
    pen.mark(column, pen.row(shape.y + Math.sin(angle) * shape.r), shape.dashed ? "·" : "∙", ink(shape.tone));
  }
}

function drawLine(pen: MapPen, shape: ShapeOf<"line">): void {
  const char = shape.width >= THICK_LINE ? "━" : "·";
  shape.points.slice(1).forEach((to, index) => {
    const from = shape.points[index];
    const steps = pen.steps(from, to);
    for (let step = 0; step <= steps; step += 1) {
      const x = from[0] + ((to[0] - from[0]) * step) / steps;
      const y = from[1] + ((to[1] - from[1]) * step) / steps;
      pen.mark(pen.column(x), pen.row(y), char, ink(shape.tone));
    }
  });
}

function drawHatch(pen: MapPen, shape: ShapeOf<"hatch">): void {
  for (let row = pen.row(shape.y); row <= pen.row(shape.y + shape.height - 1); row += 1) {
    for (let column = pen.column(shape.x); column <= pen.column(shape.x + shape.width - 1); column += 1) {
      if ((row + column) % 2 === 0) {
        pen.mark(column, row, "╱", ink(shape.tone));
      }
    }
  }
}

function drawTexts(pen: MapPen, texts: readonly ShapeOf<"text">[]): void {
  const taken = new Set<string>();
  for (const shape of texts) {
    const chars = [...shape.text];
    const row = pen.row(shape.y);
    const start = pen.column(shape.x) - offset(shape.align, chars.length);
    const cells = chars.map((_, index) => `${start + index},${row}`);
    if (cells.every((cell) => !taken.has(cell))) {
      chars.forEach((char, index) => pen.mark(start + index, row, char, ink(shape.tone)));
      [...cells, `${start + chars.length},${row}`].forEach((cell) => taken.add(cell));
    }
  }
}

function offset(align: ShapeOf<"text">["align"], length: number): number {
  if (align === "right") {
    return length;
  }
  return align === "center" ? Math.floor(length / 2) : 0;
}
