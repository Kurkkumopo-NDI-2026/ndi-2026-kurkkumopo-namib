import { CanvasTexture, SRGBColorSpace } from "three";
import { AMBER, CYAN, GREY, PINK, RED, YELLOW } from "./palette";

/** The glass of each monitor set on a mount of the cockpit model, by node name. */
export const MOUNTED_SCREENS = [
  "Screen_Drone",
  "Screen_Checklist",
  "Screen_Metrics",
  "Screen_Alerts",
  "Screen_Minitel",
  "Screen_Aux_1",
  "Screen_Aux_2",
] as const;

export type MountedScreen = (typeof MOUNTED_SCREENS)[number];
export type ToolScreen = Exclude<MountedScreen, "Screen_Drone">;

/** Every monitor of the cockpit: those on the mounts, and the map console built on the desk. */
export const SCREEN_NAMES = [...MOUNTED_SCREENS, "Screen_Map"] as const;

export type ScreenName = (typeof SCREEN_NAMES)[number];

/** The monitors that show the mission as it stands. */
export const LIVE_SCREENS = [
  "Screen_Checklist",
  "Screen_Metrics",
  "Screen_Alerts",
  "Screen_Aux_1",
  "Screen_Aux_2",
] as const satisfies readonly ToolScreen[];

export type LiveScreen = (typeof LIVE_SCREENS)[number];

/** Short name of each monitor, shown when the player aims at it. */
export const SCREEN_LABELS: Readonly<Record<ScreenName, string>> = {
  Screen_Drone: "Vue drone",
  Screen_Checklist: "Check-list",
  Screen_Metrics: "Cockpit",
  Screen_Alerts: "Alertes",
  Screen_Minitel: "Minitel",
  Screen_Aux_1: "Machines",
  Screen_Aux_2: "Énergie",
  Screen_Map: "Carte",
};

/**
 * How a line speaks: a warning in amber, a danger in red; on the Minitel, a question of MIRA to answer by yes or no in
 * yellow, what the explorer typed in cyan, an alert in pink.
 */
export type Tone = "warning" | "danger" | "question" | "typed" | "alert";

/** A line of a page: plain text in the page ink, or text in a tone. */
export type ScreenLine = string | { readonly text: string; readonly tone: Tone };

export interface ScreenPage {
  readonly title: string;
  /** Phosphor colour of the text. */
  readonly ink: string;
  readonly lines: readonly ScreenLine[];
  /** Function keys shown on the bottom line. */
  readonly keys: string;
  /** A word shown big across the middle of the tube, in the ink of the alerts: none when empty or missing. */
  readonly banner?: string;
}

const TONE_INKS: Readonly<Record<Tone, string>> = {
  warning: AMBER,
  danger: RED,
  question: YELLOW,
  typed: CYAN,
  alert: PINK,
};

/** The page the Minitel opens on: its title and its keys, before MIRA speaks. */
export const SCREEN_PAGES = {
  Screen_Minitel: {
    title: "3615 MIRAGE  TELE-ASSISTANCE VIE",
    ink: GREY,
    // Empty: the first words on the tube are those of the visit, so that nothing is said twice.
    lines: [],
    keys: "MENU + ENTREE : AIDE · FLECHES : RELIRE",
  },
} satisfies Readonly<Record<"Screen_Minitel", ScreenPage>>;

export const PAGE_SIZE = { width: 640, height: 480 } as const;

const LINE_HEIGHT = 30;
const MARGIN = 22;
const BANNER_SIZE = 96;
/** Width of a character of a monospace font, for its size. */
const MONOSPACE_WIDTH = 0.6;

export type Pen = Pick<CanvasRenderingContext2D, "fillStyle" | "font" | "textBaseline" | "fillRect" | "fillText">;

/** Draws a page the way a text terminal would: title bar, lines, function keys. */
export function paintPage(pen: Pen, page: ScreenPage): void {
  pen.fillStyle = "#050807";
  pen.fillRect(0, 0, PAGE_SIZE.width, PAGE_SIZE.height);

  pen.font = "bold 22px monospace";
  pen.textBaseline = "top";
  pen.fillStyle = page.ink;
  pen.fillRect(0, MARGIN - 6, PAGE_SIZE.width, LINE_HEIGHT + 4);
  pen.fillStyle = "#050807";
  pen.fillText(page.title, MARGIN, MARGIN);

  page.lines.forEach((line, index) => {
    const plain = typeof line === "string";
    pen.fillStyle = plain ? page.ink : TONE_INKS[line.tone];
    pen.fillText(plain ? line : line.text, MARGIN, MARGIN + (index + 2) * LINE_HEIGHT);
  });
  pen.fillStyle = page.ink;
  pen.fillText(page.keys, MARGIN, PAGE_SIZE.height - MARGIN - LINE_HEIGHT);
  if (page.banner) {
    paintBanner(pen, page.banner);
  }
}

/** A word big across the middle of the tube, centred, in the ink of the alerts. */
function paintBanner(pen: Pen, word: string): void {
  pen.font = `bold ${BANNER_SIZE}px monospace`;
  pen.fillStyle = PINK;
  const width = word.length * BANNER_SIZE * MONOSPACE_WIDTH;
  pen.fillText(word, (PAGE_SIZE.width - width) / 2, (PAGE_SIZE.height - BANNER_SIZE) / 2);
}

/** The 2D pen of a canvas. */
export function penOf(canvas: HTMLCanvasElement): Pen {
  const pen = canvas.getContext("2d");
  if (!pen) {
    throw new Error("Canvas 2D drawing is not available");
  }
  return pen;
}

/** Paints a page on a canvas and wraps it as a picture for a monitor. */
export function createPageTexture(page: ScreenPage, canvas: HTMLCanvasElement): CanvasTexture {
  canvas.width = PAGE_SIZE.width;
  canvas.height = PAGE_SIZE.height;
  paintPage(penOf(canvas), page);
  const texture = new CanvasTexture(canvas);
  texture.colorSpace = SRGBColorSpace;
  return texture;
}
