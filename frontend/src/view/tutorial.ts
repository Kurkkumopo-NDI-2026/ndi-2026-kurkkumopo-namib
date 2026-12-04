import type { Command } from "../game/commands";
import { minitelText } from "../mira/reply";
import type { FocusTarget } from "./focus";

/** What the game tells the tutorial: the view changed, an order was given, a message went to MIRA, or a skip. */
export type TutorialSignal =
  | { readonly kind: "view"; readonly view: FocusTarget }
  | { readonly kind: "order"; readonly command: Command }
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "skip" };

/** Whether an order puts the camp on a diet: the economy lever, or a device on standby through MIRA. */
function savesEnergy(command: Command): boolean {
  return (command.type === "economy" && command.on) || (command.type === "standby" && command.standby);
}

interface Step {
  /** Name of the step in the list of the visor. */
  readonly label: string;
  /** What to do, and with which key or click. */
  readonly action: string;
  /** What MIRA writes on the Minitel as the step starts, uppercase without accents. */
  readonly mira: readonly string[];
  readonly isDone: (signal: TutorialSignal) => boolean;
}

const STEPS: readonly Step[] = [
  {
    label: "Quitter le Minitel",
    action: "Tab ou clic : retour au poste",
    mira: [
      "JE SUIS MIRA, TON ASSISTANTE DE BORD.",
      "SI TU NE SAIS PLUS QUOI FAIRE, REVIENS",
      "ICI : LIS ET SUIS CE QUE JE TE DIS.",
      "TU ES AU COCKPIT, DESERT DU NAMIB.",
      "4 JOURS A TENIR : CHAQUE JOUR, TIENS",
      "JUSQU'AU SOIR, LE CAMP ET TON CORPS.",
      "JE TE FAIS VISITER. LE TEMPS ATTEND.",
      "QUITTE LA CONSOLE : TAB OU CLIC.",
      "ECHAP PUIS 2 POUR PASSER LA VISITE.",
    ],
    isDone: (signal) => signal.kind === "view" && signal.view === null,
  },
  {
    label: "Ouvrir une TV",
    action: "Tourne la tête, vise la Check-list et clique",
    mira: ["TOURNE LA TETE ET CLIQUE SUR UNE TV.", "LA CHECK-LIST DONNE TES OBJECTIFS."],
    isDone: (signal) => signal.kind === "view" && signal.view !== null && signal.view !== "Screen_Minitel",
  },
  {
    label: "Revenir au poste",
    action: "Clic ou Espace : retour au poste",
    mira: ["CLIC OU ESPACE POUR REVENIR AU POSTE."],
    isDone: (signal) => signal.kind === "view" && signal.view === null,
  },
  {
    label: "Mettre en veille",
    action: "Regarde le pupitre en bas, clic sur le levier ÉCO",
    mira: ["CHAQUE APPAREIL BOIT DU COURANT.", "BAISSE LE LEVIER ECO AU PUPITRE :", "JE COUPE CE QUI NE SERT PAS."],
    isDone: (signal) => signal.kind === "order" && savesEnergy(signal.command),
  },
  {
    label: "Lancer une machine",
    action: "Pupitre, à droite : clic sur MULE pour la lancer",
    mira: ["LES MACHINES TRAVAILLENT DEHORS.", "LANCE LA MULE, OU RAPPELLE-LA."],
    isDone: (signal) => signal.kind === "order" && signal.command.type === "deploy",
  },
  {
    label: "Piloter le drone",
    action: "Clic sur la TV Drone, puis bouge la souris ou appuie sur Z",
    mira: ["LE DRONE CARTOGRAPHIE LA DUNE 7.", "OUVRE LA TV DRONE ET PILOTE :", "SOURIS : CAP, Z : AVANCER."],
    isDone: (signal) => signal.kind === "order" && signal.command.type === "steer",
  },
  {
    label: "Ouvrir les Alertes",
    action: "Clic sur la TV Alertes : une crise s'y règle avec 1, 2 ou 3",
    mira: ["UNE CRISE S'AFFICHE SUR LES ALERTES.", "REPONDS 1, 2 OU 3 AVANT LE COMPTE A 0."],
    isDone: (signal) => signal.kind === "view" && signal.view === "Screen_Alerts",
  },
  {
    label: "Interroger MIRA",
    action: "Ouvre le Minitel, tape ETAT puis Entrée",
    mira: ["REVIENS ICI ET DEMANDE-MOI : ETAT."],
    isDone: (signal) => signal.kind === "message",
  },
  {
    label: "Demander pourquoi",
    action: "Sur le Minitel, tape POURQUOI puis Entrée",
    mira: ["APRES UN CONSEIL, DEMANDE POURQUOI."],
    isDone: (signal) => signal.kind === "message" && minitelText(signal.text).includes("POURQUOI"),
  },
];

/** Said at the end of the visit, done or skipped: the console stays the place to come back to. */
const COME_BACK = "EN CAS DE DOUTE, REVIENS ME VOIR.";
/** How to answer what MIRA suggests from now on, unasked. */
const ANSWER_HER = "JE CONSEILLE. O : OUI. N : NON.";
const FINISHED = ["VISITE TERMINEE. LE RAID COMMENCE.", COME_BACK, ANSWER_HER, "BONNE ROUTE, STEPHANE."];
const SKIPPED = ["VISITE PASSEE. LE RAID COMMENCE.", COME_BACK, ANSWER_HER];

/** How far the player is in the tutorial: the rank of the current step, or past the last one when done. */
export interface Tutorial {
  readonly step: number;
  readonly skipped: boolean;
}

export const TUTORIAL_START: Tutorial = { step: 0, skipped: false };

/** True while the tutorial leads the game, the mission waiting. */
export function isRunning(state: Tutorial): boolean {
  return !state.skipped && state.step < STEPS.length;
}

/** The tutorial once the game sent a signal: the same state when nothing changed. */
export function advance(state: Tutorial, signal: TutorialSignal): Tutorial {
  if (!isRunning(state)) {
    return state;
  }
  if (signal.kind === "skip") {
    return { ...state, skipped: true };
  }
  return STEPS[state.step].isDone(signal) ? { ...state, step: state.step + 1 } : state;
}

/** What MIRA says as the tutorial reaches a state: the next step, or the start of the raid. */
export function miraLines(state: Tutorial): readonly string[] {
  if (state.skipped) {
    return SKIPPED;
  }
  return state.step < STEPS.length ? STEPS[state.step].mira : FINISHED;
}

export type StepStatus = "done" | "current" | "todo";

/** What the visor shows of the tutorial: the list of the steps, and the bar at the bottom that leads the player. */
export interface TutorialPanel {
  readonly shown: boolean;
  readonly steps: readonly { readonly label: string; readonly status: StepStatus }[];
  /** Rank and name of the current step, such as "Étape 4 / 8 · Mettre en veille", empty once over. */
  readonly heading: string;
  /** What to do for the current step, empty once the tutorial is over. */
  readonly action: string;
}

function statusOf(rank: number, current: number): StepStatus {
  if (rank < current) {
    return "done";
  }
  return rank === current ? "current" : "todo";
}

export function tutorialPanel(state: Tutorial): TutorialPanel {
  const shown = isRunning(state);
  return {
    shown,
    steps: STEPS.map(({ label }, rank) => ({ label, status: statusOf(rank, state.step) })),
    heading: shown ? `Étape ${state.step + 1} / ${STEPS.length} · ${STEPS[state.step].label}` : "",
    action: shown ? STEPS[state.step].action : "",
  };
}

/** The line that tells how to skip: from the pause menu. */
export const SKIP_HINT = "Échap puis 2 : passer la visite";
