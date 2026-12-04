import { AMBER, BLUE, CYAN, GREEN, GREY, PINK, RED, YELLOW } from "../scene/palette";
import type { ScreenLine, ScreenPage, Tone } from "../scene/screens";
import type { Canvas } from "./canvas";

export interface Box {
  readonly x: number;
  readonly y: number;
  readonly width: number;
  readonly height: number;
}

const INKS: Readonly<Record<string, number>> = {
  [GREEN]: 84,
  [AMBER]: 215,
  [RED]: 203,
  [GREY]: 254,
  [BLUE]: 111,
  [YELLOW]: 227,
  [CYAN]: 87,
  [PINK]: 205,
};
const TONES: Readonly<Record<Tone, number>> = {
  warning: INKS[AMBER],
  danger: INKS[RED],
  question: INKS[YELLOW],
  typed: INKS[CYAN],
  alert: INKS[PINK],
};
const LABEL_INK = 117;
const LOOSE_ENDS = new Set([" ", ",", ";", ":", ".", "·"]);

export function foreground(code: number): string {
  return `38;5;${code}`;
}

export function banner(code: number): string {
  return `1;38;5;16;48;5;${code}`;
}

export function fit(text: string, width: number): string {
  const chars = [...text];
  if (chars.length <= width) {
    return text;
  }
  const head = chars.slice(0, width - 1).join("");
  const space = head.lastIndexOf(" ");
  return `${withoutLooseEnd(space > width / 3 ? head.slice(0, space) : head)}…`;
}

function withoutLooseEnd(text: string): string {
  let end = text.length;
  while (end > 0 && LOOSE_ENDS.has(text[end - 1])) {
    end -= 1;
  }
  return text.slice(0, end);
}

export function drawMonitor(canvas: Canvas, box: Box, page: ScreenPage, label = ""): void {
  const ink = INKS[page.ink] ?? INKS[GREEN];
  const inner = box.width - 2;
  const text = box.width - 4;
  const showKeys = page.keys !== "" && box.height > 3;
  drawFrame(canvas, box, foreground(ink));
  canvas.write(box.x + 1, box.y + 1, ` ${fit(page.title, inner - 1)}`.padEnd(inner), banner(ink));
  page.lines.slice(0, bodyRows(box, page.keys)).forEach((line, index) => {
    canvas.write(box.x + 2, box.y + 2 + index, fit(textOf(line), text), styleOf(line, ink));
  });
  if (showKeys) {
    canvas.write(box.x + 2, box.y + box.height - 2, fit(page.keys, text), foreground(ink));
  }
  if (label !== "") {
    canvas.write(box.x + 2, box.y + box.height - 1, ` ${fit(label, text - 2)} `, `1;${foreground(LABEL_INK)}`);
  }
}

export function bodyRows(box: Box, keys: string): number {
  const rows = box.height - 3;
  return Math.max(0, rows - (keys !== "" && rows > 0 ? 1 : 0));
}

function drawFrame(canvas: Canvas, box: Box, style: string): void {
  const span = "━".repeat(box.width - 2);
  canvas.write(box.x, box.y, `┏${span}┓`, style);
  for (let row = 1; row < box.height - 1; row += 1) {
    canvas.write(box.x, box.y + row, "┃", style);
    canvas.write(box.x + box.width - 1, box.y + row, "┃", style);
  }
  canvas.write(box.x, box.y + box.height - 1, `┗${span}┛`, style);
}

function textOf(line: ScreenLine): string {
  return typeof line === "string" ? line : line.text;
}

function styleOf(line: ScreenLine, ink: number): string {
  return typeof line === "string" ? foreground(ink) : `1;${foreground(TONES[line.tone])}`;
}
