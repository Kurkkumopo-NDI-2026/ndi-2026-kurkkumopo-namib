import { CanvasTexture, SRGBColorSpace } from "three";
import { AMBER, BLUE, GREEN, GREY, RED } from "./palette";

/** The glass of each monitor in the cockpit model, by node name. */
export const SCREEN_NAMES = [
  "Screen_Drone",
  "Screen_Checklist",
  "Screen_Metrics",
  "Screen_Alerts",
  "Screen_Minitel",
  "Screen_Aux_1",
  "Screen_Aux_2",
] as const;

export type ScreenName = (typeof SCREEN_NAMES)[number];
export type ToolScreen = Exclude<ScreenName, "Screen_Drone">;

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
  Screen_Aux_1: "Liaison QG",
  Screen_Aux_2: "Caméra mule",
};

/** How loud a line speaks: a warning in amber, a danger in red. */
export type Tone = "warning" | "danger";

/** A line of a page: plain text in the page ink, or text in a tone. */
export type ScreenLine = string | { readonly text: string; readonly tone: Tone };

export interface ScreenPage {
  readonly title: string;
  /** Phosphor colour of the text. */
  readonly ink: string;
  readonly lines: readonly ScreenLine[];
  /** Function keys shown on the bottom line. */
  readonly keys: string;
}

const TONE_INKS: Readonly<Record<Tone, string>> = { warning: AMBER, danger: RED };

/** Sample pages shown until the tools are wired to the mission state. */
export const SCREEN_PAGES = {
  Screen_Checklist: {
    title: "CHECK-LIST  PAQUETAGE DE SORTIE",
    ink: GREEN,
    lines: [
      "RAID DUNE 7     DUREE 4 J     DEPART 05:30",
      "",
      "[X] EAU              12 L / 12 L",
      "[X] VIVRES           4 J",
      "[X] RADIO VHF        CHARGE 96 %",
      "[X] TELEPHONE SAT    CHARGE 81 %",
      "[ ] ABRI DE SURVIE   NON SANGLE",
      "[X] TROUSSE MEDICALE",
      "[ ] BALISE           PILE 34 %  A CHANGER",
      "",
      "MULE QRX16           CHARGEE 58 / 70 KG",
    ],
    keys: "F1=VALIDER  F2=DETAIL  F5=RAFRAICHIR",
  },
  Screen_Metrics: {
    title: "COCKPIT  ENVIRONNEMENT ET PHYSIOLOGIE",
    ink: GREEN,
    lines: [
      "AIR         47 C     SOL        70 C",
      "HYGRO        8 %     VENT       12 KM/H",
      "NUITS J-4   18 / 16 / 19 / 17 C",
      "",
      "FREQ CARDIAQUE       96 BPM",
      "TEMP CORPORELLE      37.9 C",
      "HYDRATATION          FAIBLE",
      "",
      "ENERGIE CAMP         SOLAIRE 2.1 KW",
      "BATTERIES            74 %",
      "EAU CAMP             318 L",
    ],
    keys: "F3=HISTORIQUE  F4=PREVISION",
  },
  Screen_Alerts: {
    title: "ALERTES",
    ink: AMBER,
    lines: [
      "05:12 CH2019   SERPENT DETECTE",
      "               SECTEUR NORD-EST",
      "05:09 COCKPIT  RISQUE COUP DE CHALEUR",
      "04:58 METEO    VENT DE SABLE VERS 16:00",
      "04:30 CAMP     PANNEAU SOLAIRE 3 ENSABLE",
      "",
      "CONSEIL : REPORTER LE DEPART",
    ],
    keys: "F1=ACQUITTER  F2=POURQUOI",
  },
  Screen_Minitel: {
    title: "3615 MIRAGE  TELE-ASSISTANCE VIE",
    ink: GREY,
    lines: [
      "LIAISON QG ............ OK",
      "VIGILANCE ............. 92 %",
      "DERNIER CONTROLE ...... 05:10",
      "",
      "MIRA> BONJOUR STEPHANE.",
      "MIRA> TU AS DORMI 5 H. PRET ?",
    ],
    keys: "SOMMAIRE   GUIDE   ENVOI",
  },
  Screen_Aux_1: {
    title: "QG  STAR COMMAND",
    ink: BLUE,
    lines: ["LIAISON SATELLITE  OK", "DERNIER RAPPORT    05:10", "PROCHAIN RAPPORT   05:40"],
    keys: "",
  },
  Screen_Aux_2: {
    title: "CAM 02  MULE QRX16",
    ink: BLUE,
    lines: ["", "", "       SIGNAL PERDU"],
    keys: "",
  },
} satisfies Readonly<Record<ToolScreen, ScreenPage>>;

export const PAGE_SIZE = { width: 640, height: 480 } as const;

const LINE_HEIGHT = 30;
const MARGIN = 22;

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
