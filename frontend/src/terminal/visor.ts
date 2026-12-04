import type { HudField } from "../view/hud";
import type { Canvas } from "./canvas";
import { fit, foreground } from "./monitor";

type Readouts = Readonly<Record<HudField, string>>;
type Part = readonly [text: string, style: string];

const HOLO = 117;
const HOLO_DIM = 66;
const CLOCK_INK = 159;
const CLOCK_COLUMN = 38;
const TIGHT_ACTIVITY = 9;
const ROBOTS: readonly (readonly [name: string, field: HudField])[] = [
  ["QRX16", "mule"],
  ["CH2019", "scout"],
  ["DRONE", "drone"],
];

export function drawVisor(canvas: Canvas, readouts: Readouts): void {
  const weather = readout([["AIR", readouts.air], ["SOL", readouts.ground]]);
  const sky = readout([["VENT", readouts.wind], ["HYGRO", readouts.humidity]]);
  canvas.write(1, 0, readouts.day.toUpperCase(), foreground(HOLO_DIM));
  canvas.write(CLOCK_COLUMN, 0, readouts.clock, `1;${foreground(CLOCK_INK)}`);
  writeParts(canvas, canvas.width - 1 - widthOf(weather), 0, weather);
  const skyStart = canvas.width - 1 - widthOf(sky);
  writeParts(canvas, skyStart, 1, sky);
  writeParts(canvas, 1, 1, robots(readouts, skyStart - 2));
}

function readout(fields: readonly (readonly [label: string, value: string])[]): Part[] {
  return fields.flatMap(([label, value], index) => [
    [`${index === 0 ? "" : "  "}${label} `, foreground(HOLO_DIM)] as const,
    [value.toUpperCase(), `1;${foreground(HOLO)}`] as const,
  ]);
}

function robots(readouts: Readouts, room: number): Part[] {
  const line = (shorten: boolean) =>
    ROBOTS.flatMap(([name, field], index) => {
      const activity = readouts[field].toUpperCase();
      return [
        [`${index === 0 ? "" : "  "}${name}`, `1;${foreground(HOLO)}`] as const,
        [` ${shorten ? fit(activity, TIGHT_ACTIVITY) : activity}`, foreground(HOLO_DIM)] as const,
      ];
    });
  const full = line(false);
  return 1 + widthOf(full) <= room ? full : line(true);
}

function widthOf(parts: readonly Part[]): number {
  return parts.reduce((width, [text]) => width + [...text].length, 0);
}

function writeParts(canvas: Canvas, x: number, y: number, parts: readonly Part[]): void {
  parts.reduce((column, [text, style]) => {
    canvas.write(column, y, text, style);
    return column + [...text].length;
  }, x);
}
