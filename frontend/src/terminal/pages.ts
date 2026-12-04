import { type LiveScreen, SCREEN_LABELS, type ScreenName } from "../scene/screens";
import { LIVE_PAGES } from "../view/pages";
import type { Box } from "./monitor";
import { CAMERAS, surveyCamera } from "../view/feed";
import { endingEntries, endingTexts } from "../view/ending";
import { holdsGame, nightfallView } from "../view/nightfall";
import { hudReadouts } from "../view/hud";
import { mapShapes } from "../view/mapShapes";
import { pauseMenu } from "../view/pause";
import { isRunning } from "../view/tutorial";
import { Canvas } from "./canvas";
import { drawDrone } from "./drone";
import { type Game, type Result } from "./game";
import { guideOf } from "./guide";
import { drawMap } from "./map";
import { minitelPage } from "./minitel";
import { bodyRows, drawMonitor, fit } from "./monitor";
import { drawSwitchboard, SWITCHBOARD_ROWS } from "./switchboard";
import { drawVisor } from "./visor";
import { drawWall, drawWallMap, livePages, WALL, type WallLabels } from "./wall";
import { GREEN } from "../scene/palette";

export interface PageContext {
  readonly url: string;
  readonly color: boolean;
}

export interface Step {
  readonly title: string;
  readonly command: string;
  readonly note: string;
}

export const SCREEN_ROUTES: Readonly<Record<string, ScreenName>> = {
  checklist: "Screen_Checklist",
  cockpit: "Screen_Metrics",
  alertes: "Screen_Alerts",
  machines: "Screen_Aux_1",
  energie: "Screen_Aux_2",
  minitel: "Screen_Minitel",
  drone: "Screen_Drone",
  carte: "Screen_Map",
};


const WIDTH = 80;
export const PILOT_KEYS = "p photo · c auto · g aller · f suivre · x stop";
export const STICK_WORDS = ["avant arriere gauche droite", "monter descendre virer_gauche virer_droite"];
export const MAP_KEYS = "t échelle · 1-9 site · entree y envoyer la mule";
const RULE = "─".repeat(WIDTH);
const VISIT: readonly ((game: Game, url: string) => string)[] = [
  (_, url) => `curl ${url}/minitel`,
  (_, url) => `curl ${url}/energie`,
  (_, url) => `curl -d commande=eco ${url}/pupitre`,
  (_, url) => `curl ${url}/alertes`,
  flyCommand,
  (_, url) => `curl ${url}/carte`,
  (_, url) => `curl -d msg=etat ${url}/minitel`,
];

function flyCommand(game: Game, url: string, key = "c"): string {
  const camera = surveyCamera(game.mission);
  if (camera === null || game.camera === camera) {
    return `curl -d pilote=${key} ${url}/drone`;
  }
  return `curl -d camera=${CAMERAS.indexOf(camera) + 1} ${url}/drone`;
}

export function paint(color: boolean) {
  const sgr = (code: string) => (text: string) => (color ? `\u001b[${code}m${text}\u001b[0m` : text);
  return {
    strong: sgr("1;38;5;229"),
    command: sgr("38;5;117"),
    dim: sgr("38;5;245"),
    key: sgr("1;38;5;16;48;5;221"),
    good: sgr("1;38;5;16;48;5;84"),
    bad: sgr("1;38;5;16;48;5;215"),
  };
}

export function nextStep(game: Game, url: string, route: string): Step {
  const { mission } = game;
  if (mission.outcome !== "running") {
    const [first] = endingEntries(mission);
    return { title: `${endingTexts(mission).title} · ${first.label}`, command: `curl -d choix=${first.key} ${url}/fin`, note: "" };
  }
  if (game.paused) {
    return { title: "Pause · la partie est figée", command: `curl -d choix=1 ${url}/menu`, note: "1 reprendre" };
  }
  if (holdsGame(game.evening)) {
    return { title: "Fin du jour", command: `curl -d suite ${url}/nuit`, note: "relancez pour passer au jour suivant" };
  }
  if (isRunning(game.tutorial)) {
    const step = game.tutorial.step;
    return { title: `Visite ${step + 1}/${VISIT.length} · MIRA guide au Minitel`, command: VISIT[step](game, url), note: `sauter la visite : curl ${url}/passer` };
  }
  return guideStep(game, url, route);
}

function guideStep(game: Game, url: string, route: string): Step {
  const guide = guideOf(game.mission);
  const step = { title: `MIRA : ${guide.text}`, note: guide.why };
  switch (guide.kind) {
    case "crisis":
      return { ...step, command: route === "alertes" ? `curl -d choix=1 ${url}/alertes` : `curl ${url}/alertes` };
    case "control":
      return { ...step, command: `curl -d commande=${guide.control} ${url}/pupitre` };
    case "drone":
      return { ...step, command: route === "drone" ? flyCommand(game, url, "p") : `curl ${url}/drone` };
    case "map":
      return { ...step, command: route === "carte" ? `curl -d touche=entree ${url}/carte` : `curl ${url}/carte` };
    case "look":
      return { ...step, command: `curl ${url}/${guide.route}` };
    case "wait":
      return { ...step, command: `curl ${url}`, note: `${guide.why} · le temps avance : relancez pour suivre` };
  }
}

function todo(step: Step, color: boolean): string[] {
  const ink = paint(color);
  return [
    ` ${ink.key(" ▶ À FAIRE ")} ${ink.strong(fit(step.title, WIDTH - 14))}`,
    `   ${ink.command(step.command)}`,
    ...(step.note === "" ? [] : [`   ${ink.dim(fit(step.note, WIDTH - 3))}`]),
  ];
}

function noticeLine(notice: Result | null, color: boolean): string[] {
  if (!notice) {
    return [];
  }
  const ink = paint(color);
  return [notice.ok ? ink.good(` ✔ ${notice.text} `) : ink.bad(` ▲ ${notice.error} `)];
}

function actions(game: Game, route: string, url: string): readonly (readonly [string, string])[] {
  switch (route) {
    case "alertes":
      return game.mission.crises.length > 0 ? [["Choisir 1-3", `curl -d choix=1 ${url}/alertes`]] : [];
    case "minitel":
      return [["Écrire", `curl -d "msg=etat" ${url}/minitel`]];
    case "pupitre":
      return [["Actionner", `curl -d commande=<commande> ${url}/pupitre`]];
    case "drone":
      return [
        ["Caméra 1-3", `curl -d camera=2 ${url}/drone`],
        ["Vision", `curl -d vision ${url}/drone`],
        ["Pilote", `curl -d pilote=p ${url}/drone`],
        ["", PILOT_KEYS],
        ["Manche", `curl -d manche=avant ${url}/drone`],
        ...STICK_WORDS.map((words): readonly [string, string] => ["", words]),
      ];
    case "carte":
      return [
        ["Échelle", `curl -d touche=t ${url}/carte`],
        ["Site 1-9", `curl -d touche=1 ${url}/carte`],
        ["Y envoyer", `curl -d touche=entree ${url}/carte`],
        ["", MAP_KEYS],
      ];
    default:
      return [];
  }
}

function footer(game: Game, route: string, context: PageContext, notice: Result | null): string[] {
  const ink = paint(context.color);
  const names = ROUTES.map((name) => (name === route ? `[${name}]` : name)).join(" ");
  return [
    ink.dim(RULE),
    ...noticeLine(notice, context.color),
    ...actions(game, route, context.url).map(([label, text]) => `   ${label.padEnd(13)}${label === "" ? ink.dim(text) : ink.command(text)}`),
    `   ${"Poste".padEnd(13)}${ink.command(`curl ${context.url}`)}`,
    `   ${"Un écran".padEnd(13)}${ink.command(`curl ${context.url}/<écran>`)}`,
    `   ${"Aide".padEnd(13)}${ink.command(`curl ${context.url}/aide`)}`,
    ` ${ink.dim("Écrans")} ${fit(names, WIDTH - 8)}`,
    "",
    ...todo(nextStep(game, context.url, route), context.color),
    "",
  ];
}

function visor(game: Game): Canvas {
  const canvas = new Canvas(WIDTH, 2);
  drawVisor(canvas, hudReadouts(game.mission));
  return canvas;
}

function minitelOf(game: Game, rows: number) {
  return minitelPage(game.conversation, game.seconds, rows);
}

export function seatPage(game: Game, context: PageContext, notice: Result | null = null): string[] {
  const canvas = new Canvas(WIDTH, 22);
  drawVisor(canvas, hudReadouts(game.mission));
  const labels: WallLabels = Object.fromEntries(Object.entries(SCREEN_ROUTES).map(([route, name]) => [name, `/${route}`]));
  const minitel = minitelOf(game, bodyRows(WALL.Screen_Minitel, "SOMMAIRE"));
  drawWall(canvas, { ...livePages(game.mission), Screen_Minitel: minitel }, labels);
  drawWallMap(canvas, mapShapes(game.mission, game.fixes, game.mapView), labels.Screen_Map);
  const drone = WALL.Screen_Drone;
  drawMonitor(canvas, drone, { title: SCREEN_LABELS.Screen_Drone.toUpperCase(), ink: GREEN, lines: [], keys: "" }, labels.Screen_Drone);
  drawDrone(canvas, { x: drone.x + 1, y: drone.y + 2, width: drone.width - 2, height: drone.height - 3 }, game, false);
  return [...lines(canvas, context.color), ...overlay(game, context), ...footer(game, "", context, notice)];
}

export function screenPage(game: Game, route: string, context: PageContext, notice: Result | null = null): string[] {
  return [...lines(visor(game), context.color), ...lines(screen(game, route), context.color), ...overlay(game, context), ...footer(game, route, context, notice)];
}

interface Drawer {
  readonly rows: number;
  readonly draw: (canvas: Canvas, game: Game, box: Box) => void;
}

const PAGE_ROWS = 15;

function live(name: LiveScreen, route: string): Drawer {
  return { rows: PAGE_ROWS, draw: (canvas, game, box) => drawMonitor(canvas, box, LIVE_PAGES[name](game.mission), `/${route}`) };
}

const DRAWERS: Readonly<Record<string, Drawer>> = {
  checklist: live("Screen_Checklist", "checklist"),
  cockpit: live("Screen_Metrics", "cockpit"),
  alertes: live("Screen_Alerts", "alertes"),
  machines: live("Screen_Aux_1", "machines"),
  energie: live("Screen_Aux_2", "energie"),
  minitel: { rows: PAGE_ROWS, draw: (canvas, game, box) => drawMonitor(canvas, box, minitelOf(game, bodyRows(box, "SOMMAIRE")), "/minitel") },
  drone: { rows: 18, draw: (canvas, game, box) => drawDrone(canvas, box, game, true) },
  carte: { rows: 25, draw: (canvas, game, box) => drawMap(canvas, box, mapShapes(game.mission, game.fixes, game.mapView)) },
  pupitre: {
    rows: SWITCHBOARD_ROWS + 2,
    draw: (canvas, game, box) => drawSwitchboard(canvas, { ...box, y: 1, height: SWITCHBOARD_ROWS }, game.mission),
  },
};

export const ROUTES: readonly string[] = Object.keys(DRAWERS);

function screen(game: Game, route: string): Canvas {
  const { rows, draw } = DRAWERS[route];
  const canvas = new Canvas(WIDTH, rows);
  draw(canvas, game, { x: 0, y: 0, width: WIDTH, height: rows });
  return canvas;
}

function lines(canvas: Canvas, color: boolean): string[] {
  return color ? canvas.colored() : canvas.plain();
}

function overlay(game: Game, context: PageContext): string[] {
  const ink = paint(context.color);
  if (game.mission.outcome !== "running") {
    const texts = endingTexts(game.mission);
    const choices = endingEntries(game.mission).map((entry) => `   ${entry.key} ${entry.label.padEnd(26)}${ink.command(`curl -d choix=${entry.key} ${context.url}/fin`)}`);
    return [ink.dim(RULE), ` ${ink.strong(texts.title)}`, ...[texts.reason, texts.exploration, texts.hint].map((line) => ` ${line}`), ...choices];
  }
  if (game.paused) {
    const menu = pauseMenu("open", isRunning(game.tutorial));
    const choices = menu.entries.filter((entry) => entry.shown).map((entry) => `   ${entry.key} ${entry.label.padEnd(26)}${ink.command(`curl -d choix=${entry.key} ${context.url}/menu`)}`);
    return [ink.dim(RULE), ` ${ink.strong(menu.title.toUpperCase())} · la partie est figée`, ...choices];
  }
  if (holdsGame(game.evening)) {
    const night = nightfallView(game.evening);
    return [ink.dim(RULE), ...night.title.map((line) => ` ${ink.strong(line)}`), ...night.lines.map((line) => ` ${line}`)];
  }
  return [];
}
