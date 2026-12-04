import type { FeedText } from "../scene/feedOverlay";
import type { Canvas } from "./canvas";
import { type Box, fit } from "./monitor";

const AMBER = 215;
const BACKING = 232;
const BAND = `1;38;5;${AMBER};48;5;${BACKING}`;
const TEXT = `38;5;${AMBER};48;5;${BACKING}`;
const TOP_ROWS = 2;
const GAP = 1;

export function drawFeedText(canvas: Canvas, box: Box, text: FeedText): void {
  band(canvas, box, 0, text.title, BAND);
  band(canvas, box, 1, text.status, TEXT);
  text.keys.forEach((line, rank) => band(canvas, box, box.height - text.keys.length + rank, line, TEXT));
  const readingsWidth = widest(text.readings);
  const readingsLeft = box.width - readingsWidth;
  block(canvas, { x: box.x + readingsLeft, y: box.y + TOP_ROWS, width: readingsWidth, height: 0 }, text.readings);
  block(canvas, { x: box.x, y: box.y + TOP_ROWS, width: readingsLeft - GAP, height: 0 }, text.notes);
  const menuWidth = widest(text.menu);
  const menuTop = Math.max(TOP_ROWS, Math.floor((box.height - text.menu.length) / 2));
  block(canvas, { x: box.x + Math.floor((box.width - menuWidth) / 2), y: box.y + menuTop, width: menuWidth, height: 0 }, text.menu);
}

function band(canvas: Canvas, box: Box, row: number, line: string, style: string): void {
  canvas.write(box.x, box.y + row, ` ${fit(line, box.width - 2)}`.padEnd(box.width), style);
}

function widest(lines: readonly string[]): number {
  return lines.length === 0 ? 0 : Math.max(...lines.map((line) => [...line].length)) + 2;
}

function block(canvas: Canvas, area: Box, lines: readonly string[]): void {
  lines.forEach((line, rank) => {
    canvas.write(area.x, area.y + rank, ` ${fit(line, area.width - 2)}`.padEnd(area.width), TEXT);
  });
}
