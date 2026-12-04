import type { Command } from "../game/commands";
import { DRONE_RETURN_BATTERY } from "../game/machines";
import { powerBalance } from "../game/power";
import { project } from "../game/projection";
import { ENERGY_CAPACITY, type MissionState } from "../game/state";
import { AUTOPILOT_DELAY, DUNE_CELLS, MAPPING_CEILING, surveyDrone } from "../game/survey";
import { foundSites } from "../game/territory";
import { suggest } from "../mira/suggestions";
import { orderLabel } from "../mira/tools";
import type { FocusTarget } from "./focus";
import { formatClock } from "./hud";
import { shout } from "./pages";

/** What the game tells the tutorial: the view changed, an order was given, a message went to MIRA, or a skip. */
export type TutorialSignal =
  | { readonly kind: "view"; readonly view: FocusTarget }
  | { readonly kind: "order"; readonly command: Command }
  | { readonly kind: "message"; readonly text: string }
  | { readonly kind: "skip" };

/** What a step waits for the player to do. */
type Goal = "seat" | "minitel" | "energy" | "save" | "alerts" | "fly" | "map" | "message";

const VIEW_GOALS: Partial<Record<Exclude<FocusTarget, null>, Goal>> = {
  Screen_Minitel: "minitel",
  Screen_Aux_2: "energy",
  Screen_Alerts: "alerts",
  Screen_Map: "map",
};

/** True for an order that spares the batteries: a device put on standby, or the generator started. */
function saves(command: Command): boolean {
  return (command.type === "standby" && command.standby) || (command.type === "generator" && command.on);
}

function orderGoal(command: Command): Goal | null {
  if (saves(command)) {
    return "save";
  }
  return command.type === "steer" || command.type === "autopilot" ? "fly" : null;
}

/** The goal a signal reaches, if any. */
function goalOf(signal: TutorialSignal): Goal | null {
  switch (signal.kind) {
    case "view":
      return signal.view === null ? "seat" : (VIEW_GOALS[signal.view] ?? null);
    case "order":
      return orderGoal(signal.command);
    case "message":
      return "message";
    case "skip":
      return null;
  }
}

/**
 * A step of the visit, in MIRA's words, uppercase without accents: the situation and the one thing to do as it
 * starts, then what changed once it is done. Texts are data: another feature may amend a step or add one.
 */
interface Step {
  readonly goal: Goal;
  /** True when only a goal reached during the step counts, such as coming back or typing; else doing it ahead counts. */
  readonly now?: boolean;
  /** The situation, then the action with its control. */
  readonly brief: (mission: MissionState) => readonly string[];
  /** The action in one line, said again when he comes back without having done it. */
  readonly reminder: string;
  /** Said instead of the brief when the player did it ahead of the script; none for a step done only now. */
  readonly ahead?: string;
  /** What changed once done. */
  readonly done: (mission: MissionState) => readonly string[];
}

/** The order MIRA's energy suggestion gives, by the words of its proposal, and the cut it avoids or delays. */
function savingLines(mission: MissionState): string[] {
  const saving = suggest(mission).find(({ id, command }) => id.startsWith("energy-") && command !== null);
  const shedding = project(mission).calm.shedding;
  const cut = shedding ? [`SANS RIEN FAIRE, JE COUPE A ${formatClock(shedding.minute)}.`] : [];
  const order = saving ? `${shout(orderLabel(saving.command!, mission))}, AU PUPITRE.` : "AU PUPITRE, METS UN APPAREIL EN VEILLE.";
  return [...cut, order];
}

/** What the saving changed: the cut of power, the energy tonight, and the air conditioning if it was cut. */
function savedLines(mission: MissionState): string[] {
  const { energy, shedding } = project(mission).calm;
  return [
    `CONSO : ${powerBalance(mission).consumption} W.`,
    shedding ? `JE COUPERAI QUAND MEME A ${formatClock(shedding.minute)}.` : "PLUS DE COUPURE AVANT CE SOIR.",
    `CE SOIR : ${energy.toFixed(1)} KWH EN BATTERIE.`,
    ...(mission.devices.climate.standby ? ["REMETS LA CLIM : SANS ELLE, TU CHAUFFES."] : []),
  ];
}

/** Whether a drone already flies for the survey, or where to launch one. */
function flyingLine(mission: MissionState): string {
  const drone = surveyDrone(mission);
  return drone ? `LE ${shout(mission.machines[drone.machine].label)} VOLE DEJA.` : "LANCE UN DRONE AU PUPITRE, A DROITE.";
}

const STEPS: readonly Step[] = [
  {
    goal: "minitel",
    now: true,
    brief: () => [
      "JE SUIS MIRA, TON ASSISTANTE DE BORD.",
      "TU ES SEUL AU CAMP, DESERT DU NAMIB.",
      "4 JOURS A TENIR. JE SURVEILLE LE CAMP,",
      "JE T'ALERTE, JE CONSEILLE. TU DECIDES.",
      "REVIENS ME LIRE QUAND TU NE SAIS PLUS QUOI FAIRE.",
      "VISITE : 3 MIN. ECHAP PUIS 2 : PASSER.",
      "TAB : QUITTE L'ECRAN, REGARDE AUTOUR.",
      "PUIS VISE-MOI ET CLIQUE.",
    ],
    reminder: "TAB, REGARDE, PUIS CLIQUE-MOI.",
    done: () => [
      "LE MUR DE TV, DE GAUCHE A DROITE :",
      "EN HAUT : MACHINES, ALERTES, ENERGIE.",
      "EN BAS : CHECK-LIST, DRONE, COCKPIT.",
      "PUPITRE DESSOUS, CARTE A GAUCHE.",
    ],
  },
  {
    goal: "energy",
    brief: (mission) => [
      `1ER SOUCI, L'ENERGIE : ${mission.resources.energy.toFixed(1)} KWH SUR ${ENERGY_CAPACITY}.`,
      "SEUL LE SOLEIL LA RECHARGE, LE JOUR.",
      "A SEC, JE COUPE DES APPAREILS ;",
      "LA CLIM EN DERNIER : ELLE T'EVITE",
      "LE COUP DE CHALEUR.",
      "OUVRE L'ECRAN ENERGIE, HAUT DROITE.",
    ],
    reminder: "ECRAN ENERGIE, HAUT DROITE.",
    ahead: "ECRAN ENERGIE DEJA VU.",
    done: (mission) => {
      const { production, consumption } = powerBalance(mission);
      return [`PRODUCTION ${production} W, CONSO ${consumption} W.`];
    },
  },
  {
    goal: "save",
    brief: (mission) => [...savingLines(mission), "PUPITRE : A GAUCHE DU MINITEL."],
    reminder: "ECONOMISE AU PUPITRE.",
    ahead: "ENERGIE DEJA ECONOMISEE, BIEN.",
    done: savedLines,
  },
  {
    goal: "alerts",
    brief: () => [
      "2E SOUCI : TEMPETE, SERPENT, MATERIEL.",
      "EN CRISE, L'HEURE S'ARRETE : 30 S.",
      "CA SONNE BIP BIP BIP : VIENS ICI OU",
      "AUX ALERTES. COUTS ET CONSEIL Y SONT.",
      "TAPE LE CHIFFRE DE TON CHOIX.",
      "AILLEURS, O ACCEPTE ET N REFUSE.",
      "OUVRE LES ALERTES, EN HAUT AU MILIEU.",
    ],
    reminder: "ECRAN ALERTES, HAUT MILIEU.",
    ahead: "ECRAN ALERTES DEJA VU.",
    done: () => ["C'EST LA QUE TU REPONDRAS AUX CRISES."],
  },
  {
    goal: "fly",
    brief: (mission) => [
      "OBJECTIF DU JOUR 1 : CARTOGRAPHIER",
      "LA DUNE 7 AU DRONE, TES YEUX DEHORS.",
      flyingLine(mission),
      "OUVRE LA VUE DRONE, EN BAS AU MILIEU.",
      "SOURIS : CAP. ZQSD/FLECHES : AVANCER.",
    ],
    reminder: "VUE DRONE, SOURIS ET ZQSD.",
    ahead: "TU AS DEJA PILOTE LE DRONE.",
    done: (mission) => [
      `SOUS ${MAPPING_CEILING} M, IL CARTOGRAPHIE CE QU'IL`,
      `SURVOLE : ${mission.survey.mapped.length} CASES SUR ${DUNE_CELLS.length}.`,
      `LACHE-LE ${AUTOPILOT_DELAY.alert} S : JE PRENDS LE MANCHE.`,
      `A ${DRONE_RETURN_BATTERY} % DE BATTERIE, IL RENTRE.`,
    ],
  },
  {
    goal: "map",
    brief: () => [
      "LE DRONE REVELE AUSSI DES SITES : EAU,",
      "PIECE DE RECHANGE, RELAIS RADIO.",
      "LA MULE VA LES CHERCHER POUR TOI.",
      "OUVRE LA CARTE, A GAUCHE DU BUREAU.",
      "T : ECHELLE. CHIFFRE : UN SITE.",
      "ENTREE : LA MULE Y VA.",
    ],
    reminder: "LA CARTE, A GAUCHE DU BUREAU.",
    ahead: "CARTE DEJA VUE.",
    done: (mission) => {
      const found = foundSites(mission).length;
      return [found > 0 ? `${found} SITE(S) CONNU(S) SUR LA CARTE.` : "AUCUN SITE ENCORE : LE DRONE CHERCHE."];
    },
  },
  {
    goal: "message",
    now: true,
    brief: () => [
      "MA MISSION : GARDER TA VIGILANCE.",
      "FATIGUE, CHALEUR, SOIF : JE SURVEILLE.",
      "A TOUJOURS LA ?, TAPE UN MOT, ENTREE.",
      "PARLE-MOI : ETAT, ENERGIE, PROJECTION,",
      "SI LABO VEILLE, AIDE, MENU.",
      "EN LIGNE, POSE-MOI AUSSI TES QUESTIONS.",
      "ESSAIE : TAPE ETAT PUIS ENTREE.",
    ],
    reminder: "TAPE ETAT PUIS ENTREE.",
    done: () => [],
  },
];

/** How far the player is in the tutorial, and what MIRA keeps track of to guide him. */
export interface Tutorial {
  /** Rank of the current step, or past the last one when done. */
  readonly step: number;
  readonly skipped: boolean;
  /** Goals the player reached during the visit, ahead of the script or not. */
  readonly reached: readonly Goal[];
  /** Seconds of play away from the Minitel since he last looked at it or a step was done. */
  readonly away: number;
  /** True once he had MIRA's last instruction in view: only then does she repeat it when he comes back. */
  readonly briefed: boolean;
}

export const TUTORIAL_START: Tutorial = {
  step: 0,
  skipped: false,
  reached: [],
  away: 0,
  briefed: true,
};

/** The tutorial after a signal or some time, and what MIRA says about it: nothing when she has nothing to say. */
export interface Progress {
  readonly tutorial: Tutorial;
  readonly lines: readonly string[];
}

/** Seconds away from the Minitel after which coming back makes MIRA repeat what to do. */
export const REPEAT_AWAY = 8;
/** Seconds away from the Minitel, the step not done, after which the visor says that MIRA waits. */
export const NUDGE_AWAY = 25;
/** The line of the visor then, in MIRA's name: no step, no progress. */
export const NUDGE = "MIRA t'attend au Minitel";

/** True while the tutorial leads the game, the mission waiting. */
export function isRunning(state: Tutorial): boolean {
  return !state.skipped && state.step < STEPS.length;
}

/** What MIRA says as the game opens: who she is, and the first thing to do. */
export function openingLines(mission: MissionState): readonly string[] {
  return STEPS[0].brief(mission);
}

/** How to answer what MIRA suggests from now on, unasked. */
const ANSWER_HER = "JE CONSEILLE. O : OUI. N : NON.";

/** The objective of the day, in one line, or nothing on a day without one. */
function objectiveLine(mission: MissionState): string[] {
  const today = mission.objectives.find(({ day }) => day === mission.day);
  return today ? [`OBJECTIF : ${shout(today.label)}.`] : [];
}

/**
 * The visit over, done or skipped: MIRA hands over the day, the objective told again after a skip. Her first gesture
 * of the day comes right after, from her suggestions, as they wake up with the end of the visit.
 */
function finish(state: Tutorial, mission: MissionState, skipped: boolean): Progress {
  const lines = skipped
    ? [`VISITE PASSEE. JOUR ${mission.day} :`, ...objectiveLine(mission), ANSWER_HER]
    : [`JOUR ${mission.day} : TIENS JUSQU'AU SOIR.`, ANSWER_HER];
  return { tutorial: { ...state, step: STEPS.length, skipped, away: 0, briefed: false }, lines };
}

/** Moves on from a step done: what changed, then the next steps, the ones done ahead acknowledged in one line each. */
function moveOn(state: Tutorial, mission: MissionState): Progress {
  const lines = [...STEPS[state.step].done(mission)];
  let step = state.step + 1;
  while (step < STEPS.length && !STEPS[step].now && state.reached.includes(STEPS[step].goal)) {
    lines.push(STEPS[step].ahead!);
    step += 1;
  }
  if (step === STEPS.length) {
    const finished = finish(state, mission, false);
    return { tutorial: finished.tutorial, lines: [...lines, ...finished.lines] };
  }
  return { tutorial: { ...state, step, away: 0, briefed: false }, lines: [...lines, ...STEPS[step].brief(mission)] };
}

/** Back at the Minitel after a while during the visit, the instruction read before: MIRA says it again. */
function welcomeBack(state: Tutorial): readonly string[] {
  return isRunning(state) && state.briefed && state.away >= REPEAT_AWAY ? [`RAPPEL : ${STEPS[state.step].reminder}`] : [];
}

/** The tutorial once the game sent a signal, with the mission as it stands. */
export function advance(state: Tutorial, signal: TutorialSignal, mission: MissionState): Progress {
  const goal = goalOf(signal);
  if (goal === "minitel") {
    const back = { ...state, away: 0 };
    return isRunning(state) && STEPS[state.step].goal === "minitel"
      ? moveOn(back, mission)
      : { tutorial: back, lines: welcomeBack(state) };
  }
  if (!isRunning(state)) {
    return { tutorial: state, lines: [] };
  }
  if (signal.kind === "skip") {
    return finish(state, mission, true);
  }
  if (goal === null) {
    return { tutorial: state, lines: [] };
  }
  const reached = state.reached.includes(goal) ? state : { ...state, reached: [...state.reached, goal] };
  return STEPS[state.step].goal === goal ? moveOn(reached, mission) : { tutorial: reached, lines: [] };
}

/** The tutorial after some seconds of play, with what fills the view: the time away from the Minitel adds up. */
export function pass(state: Tutorial, seconds: number, focused: FocusTarget): Tutorial {
  const reading = focused === "Screen_Minitel";
  if (reading && state.away === 0 && state.briefed) {
    return state;
  }
  return { ...state, away: reading ? 0 : state.away + seconds, briefed: state.briefed || reading };
}

/** The line of the visor: that MIRA waits at the Minitel, once the player has been away a while during the visit. */
export function nudge(state: Tutorial): string {
  return isRunning(state) && state.away >= NUDGE_AWAY ? NUDGE : "";
}
