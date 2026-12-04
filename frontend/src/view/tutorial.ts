import type { Command } from "../game/commands";
import { DRONE_RETURN_BATTERY } from "../game/machines";
import { powerBalance } from "../game/power";
import { project } from "../game/projection";
import { ENERGY_CAPACITY, type MissionState } from "../game/state";
import { AUTOPILOT_DELAY, CANYON_VIEWS, surveyDrone } from "../game/survey";
import { foundSites } from "../game/territory";
import type { FocusTarget } from "./focus";
import { formatClock } from "./hud";
import { shout } from "./pages";

/** The clock of the mission runs at the pace of a real one during the visit: a mission minute for a real one. */
export const VISIT_MINUTES_PER_SECOND = 1 / 60;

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

/** True for the order the visit asks for to spare the batteries: the economy mode, on its lever. */
function saves(command: Command): boolean {
  return command.type === "economy" && command.on;
}

/** True for an order to the survey drone: its stick, its autopilot, a photo, or its launch. */
function flies(command: Command): boolean {
  return ["steer", "autopilot", "photo"].includes(command.type) || (command.type === "deploy" && command.deployed && command.machine.startsWith("drone"));
}

function orderGoal(command: Command): Goal | null {
  if (saves(command)) {
    return "save";
  }
  return command.type === "steer" || command.type === "autopilot" ? "fly" : null;
}

/** The orders a step lets through; the steps that only show a screen let none. */
const STEP_ORDERS: Partial<Record<Goal, (command: Command) => boolean>> = { save: saves, fly: flies };

/** What the visor says of an order the visit holds back. */
export const HELD_BACK = "Pas maintenant : suis la visite de MIRA";

/**
 * True when an order may go through: during the visit, only what the step under way asks for, and the answer to a
 * crisis. Everything else waits, so that the camp stays as MIRA describes it.
 */
export function allows(state: Tutorial, command: Command): boolean {
  if (!isRunning(state) || command.type === "choose") {
    return true;
  }
  return STEP_ORDERS[STEPS[state.step].goal]?.(command) ?? false;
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
  /** True when only a goal reached during the step counts, such as an order or typing; else a screen seen ahead counts. */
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

/** The cut of power that waits for a camp left as it is, then the one lever that avoids or delays it. */
function savingLines(mission: MissionState): string[] {
  const shedding = project(mission).calm.shedding;
  const cut = shedding ? [`SANS RIEN FAIRE, JE COUPE DES APPAREILS A ${formatClock(shedding.minute)}.`] : [];
  return [
    ...cut,
    "LE MODE ECONOMIE MET EN VEILLE CE QUI NE SERT PAS.",
    "LE PUPITRE EST A GAUCHE DU MINITEL.",
    "CLIQUE SON LEVIER ECO.",
  ];
}

/** What the saving changed: the cut of power, the energy tonight, and the air conditioning if it was cut. */
function savedLines(mission: MissionState): string[] {
  const { energy, shedding } = project(mission).calm;
  return [
    `BIEN. LE CAMP CONSOMME ${powerBalance(mission).consumption} W.`,
    shedding ? `JE COUPERAI QUAND MEME A ${formatClock(shedding.minute)}.` : "PLUS DE COUPURE AVANT CE SOIR.",
    `CE SOIR : ${energy.toFixed(1)} KWH EN BATTERIE.`,
    ...(mission.devices.climate.standby ? ["RALLUME LA CLIM : SANS ELLE, TU CHAUFFES."] : []),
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
      "BONJOUR. JE SUIS MIRA, TON ASSISTANTE.",
      "TU ES SEUL AU CAMP, DANS LE NAMIB.",
      "TON BUT : TENIR 4 JOURS.",
      "CHAQUE JOUR A UN OBJECTIF.",
      "JE TE DIS QUOI FAIRE, TU DECIDES.",
      "APPUIE SUR TAB POUR QUITTER L'ECRAN.",
      "PUIS VISE LE MINITEL ET CLIQUE.",
      "ECHAP PUIS 2 : PASSER LA VISITE.",
    ],
    reminder: "TAB, PUIS CLIQUE LE MINITEL.",
    done: () => [
      "VOICI LE MUR D'ECRANS DEVANT TOI.",
      "EN HAUT : MACHINES, ALERTES, ENERGIE.",
      "EN BAS : CHECK-LIST, DRONE, COCKPIT.",
      "LE PUPITRE DE COMMANDE EST DESSOUS.",
    ],
  },
  {
    goal: "energy",
    brief: (mission) => [
      `D'ABORD L'ENERGIE : ${mission.resources.energy.toFixed(1)} KWH SUR ${ENERGY_CAPACITY}.`,
      "LE SOLEIL RECHARGE LES BATTERIES.",
      "SI ELLES SE VIDENT, JE COUPE DES APPAREILS, LA CLIM EN DERNIER.",
      "CLIQUE L'ECRAN ENERGIE, EN HAUT A DROITE.",
    ],
    reminder: "OUVRE L'ECRAN ENERGIE.",
    ahead: "TU AS DEJA VU L'ECRAN ENERGIE.",
    done: (mission) => {
      const { production, consumption } = powerBalance(mission);
      return [`LE CAMP PRODUIT ${production} W ET CONSOMME ${consumption} W.`];
    },
  },
  {
    goal: "save",
    now: true,
    brief: savingLines,
    reminder: "CLIQUE LE LEVIER ECO.",
    done: savedLines,
  },
  {
    goal: "alerts",
    brief: () => [
      "ENSUITE, LES CRISES : TEMPETE, SERPENT, MATERIEL.",
      "UNE ALARME SONNE : L'HEURE S'ARRETE.",
      "TU AS 30 S POUR CHOISIR 1, 2 OU 3.",
      "CLIQUE L'ECRAN ALERTES, EN HAUT AU MILIEU.",
    ],
    reminder: "OUVRE L'ECRAN ALERTES.",
    ahead: "TU AS DEJA VU L'ECRAN ALERTES.",
    done: () => ["C'EST ICI QUE TU REPONDRAS AUX CRISES."],
  },
  {
    goal: "fly",
    now: true,
    brief: (mission) => [
      "OBJECTIF DU JOUR : LA CARTE DU CANYON.",
      `1. LE DRONE PREND ${CANYON_VIEWS.length} PHOTOS DU CANYON.`,
      "2. LE QG LES ANALYSE, ENVOIE LA CARTE.",
      "3. LA MULE PART EXPLORER LE CANYON.",
      flyingLine(mission),
      "OUVRE L'ECRAN DRONE, EN BAS AU MILIEU.",
      "SOURIS : TOURNER. ZQSD : AVANCER.",
    ],
    reminder: "PILOTE A L'ECRAN DRONE.",
    done: (mission) => [
      "VOLE JUSQU'A LA BALISE ORANGE.",
      `LA, TAPE P POUR LA PHOTO : ${mission.survey.shots.length} SUR ${CANYON_VIEWS.length}.`,
      `SI TU LACHES LE DRONE ${AUTOPILOT_DELAY.alert} S, JE PILOTE.`,
      `A ${DRONE_RETURN_BATTERY} % DE BATTERIE, IL RENTRE SEUL.`,
    ],
  },
  {
    goal: "map",
    brief: () => [
      "LE DRONE DECOUVRE AUSSI DES SITES : EAU, PIECES, RELAIS RADIO.",
      "LA MULE Y VA, DEPUIS LA CARTE.",
      "OUVRE LA CARTE, A GAUCHE DU BUREAU.",
      "T : ZOOM. CHIFFRE : SITE. ENTREE : ALLER.",
    ],
    reminder: "OUVRE LA CARTE, A GAUCHE.",
    ahead: "TU AS DEJA VU LA CARTE.",
    done: (mission) => {
      const found = foundSites(mission).length;
      return [found > 0 ? `${found} SITE(S) CONNU(S) SUR LA CARTE.` : "PAS ENCORE DE SITE : LE DRONE CHERCHE."];
    },
  },
  {
    goal: "message",
    now: true,
    brief: () => [
      "MON ROLE : VEILLER SUR TOI.",
      "JE SURVEILLE TA FATIGUE, LA CHALEUR ET LA SOIF.",
      "SI JE DEMANDE TOUJOURS LA ?, REPONDS UN MOT.",
      "PARLE-MOI : ETAT, ENERGIE, AIDE.",
      "FLECHES HAUT ET BAS : RELIRE MES MESSAGES.",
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
const ANSWER_HER = "QUAND JE PROPOSE UN ORDRE : O POUR OUI, N POUR NON.";
/** Where the objective of the day and its step to do now stay in sight. */
const WHERE_TO_LOOK = "OBJECTIF ET ETAPES : ECRAN CHECK-LIST.";
/** How to let an outside assistant follow the camp: the word that gives the pairing code of the QG link. */
const LINK_CODE = "TAPE CODE : RELIER UNE IA DU QG AU CAMP.";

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
    ? [`VISITE PASSEE. JOUR ${mission.day} :`, ...objectiveLine(mission), WHERE_TO_LOOK, ANSWER_HER, LINK_CODE]
    : [`LA VISITE EST FINIE. JOUR ${mission.day} : A TOI DE JOUER.`, WHERE_TO_LOOK, ANSWER_HER, LINK_CODE];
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
