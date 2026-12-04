import type { MissionState } from "../game/state";
import { GREEN } from "../scene/palette";
import { SCREEN_LABELS, type ScreenLine, type ScreenName, type ScreenPage } from "../scene/screens";
import { FRAME } from "../view/mapDraw";
import type { Shape } from "../view/mapShapes";
import { LIVE_PAGES } from "../view/pages";
import type { Canvas } from "./canvas";
import { drawMap } from "./map";
import { type Box, drawMonitor } from "./monitor";

export type WallPages = Partial<Record<ScreenName, ScreenPage>>;
export type WallLabels = Partial<Record<ScreenName, string>>;

export const WALL: Readonly<Record<ScreenName, Box>> = {
  Screen_Checklist: { x: 0, y: 2, width: 27, height: 10 },
  Screen_Alerts: { x: 0, y: 12, width: 27, height: 10 },
  Screen_Drone: { x: 27, y: 2, width: 26, height: 8 },
  Screen_Minitel: { x: 27, y: 10, width: 26, height: 6 },
  Screen_Map: { x: 27, y: 16, width: 26, height: 6 },
  Screen_Metrics: { x: 53, y: 2, width: 27, height: 8 },
  Screen_Aux_1: { x: 53, y: 10, width: 27, height: 6 },
  Screen_Aux_2: { x: 53, y: 16, width: 27, height: 6 },
};

export function livePages(mission: MissionState): WallPages {
  return Object.fromEntries(Object.entries(LIVE_PAGES).map(([name, page]) => [name, page(mission)]));
}

export function drawWall(canvas: Canvas, pages: WallPages, labels: WallLabels = {}): void {
  for (const name of Object.keys(WALL) as ScreenName[]) {
    const page = pages[name];
    if (page) {
      drawMonitor(canvas, WALL[name], glance(page), labels[name]);
    }
  }
}

export function drawWallMap(canvas: Canvas, shapes: readonly Shape[], label = ""): void {
  const box = WALL.Screen_Map;
  const page = { title: SCREEN_LABELS.Screen_Map.toUpperCase(), ink: GREEN, lines: [], keys: "" };
  drawMonitor(canvas, box, page, label);
  const ground = { x: box.x + 1, y: box.y + 2, width: box.width - 2, height: box.height - 3 };
  drawMap(canvas, ground, shapes.filter(isGround), { ...FRAME });
}

function isGround(shape: Shape): boolean {
  return shape.kind !== "text" && !(shape.kind === "rect" && shape.width >= FRAME.width);
}

function glance(page: ScreenPage): ScreenPage {
  return { ...page, title: tighten(page.title), lines: page.lines.map(tightenLine) };
}

function tightenLine(line: ScreenLine): ScreenLine {
  return typeof line === "string" ? tighten(line) : { ...line, text: tighten(line.text) };
}

function tighten(text: string): string {
  return text.replace(/ {3,}/g, "  ");
}
