import { cartographyStage, isTransmitting } from "../game/cartography";
import { atWork, WORK } from "../game/mission";
import type { MissionState, Objective } from "../game/state";
import { CANYON_VIEWS, surveyDrone } from "../game/survey";

/** Where a step of the objective of the day stands. */
export type StepState = "done" | "now" | "todo";

/** A step of the objective of the day: what it is, and the gesture that does it, with where it is done. */
export interface GuideStep {
  readonly label: string;
  readonly state: StepState;
  /** What to do for it now, in plain French: the screen or the control, and the key. */
  readonly how: string;
}

/** The objective of the day cut in steps, for the visor and the check-list. */
export interface Guide {
  readonly title: string;
  readonly steps: readonly GuideStep[];
}

/** A step before its state is known: the steps before the current one are done, the ones after wait. */
type Draft = readonly [label: string, how: string];

function ranked(drafts: readonly Draft[], current: number): GuideStep[] {
  return drafts.map(([label, how], rank) => {
    const state: StepState = rank < current ? "done" : rank === current ? "now" : "todo";
    return { label, how, state };
  });
}

const percent = (share: number): string => `${Math.floor(share * 100)} %`;

const LAUNCH_HOW = "Au pupitre : clique le levier d'un drone";
const SHOOT_HOW = "Écran drone : suis le repère PHOTO, touche P";
const ROVER_HOW = "Carte à gauche : T, chiffre du site, Entrée";

/** The rank of the step the map of the canyon stands at, from 0; past the last one once done. */
function canyonRank(state: MissionState): number {
  const stage = cartographyStage(state);
  if (stage === "photos") {
    return surveyDrone(state) ? 1 : 0;
  }
  return { analysis: 2, rover: 3, done: 4 }[stage];
}

function canyonSteps(state: MissionState): GuideStep[] {
  const { shots, analysis } = state.survey;
  const onItsWay = state.exploration.expedition !== null;
  return ranked(
    [
      ["Lancer un drone", LAUNCH_HOW],
      [`Photographier le canyon ${shots.length} / ${CANYON_VIEWS.length}`, SHOOT_HOW],
      [
        `Le QG analyse les photos ${percent(analysis)}`,
        isTransmitting(state) ? "Rien à faire : garde l'antenne allumée" : "Au pupitre : rallume l'antenne",
      ],
      ["Envoyer la mule explorer le canyon", onItsWay ? "La mule est en route : rien à faire" : ROVER_HOW],
    ],
    canyonRank(state),
  );
}

const MULE_STEP: Draft = ["Sortir la mule", "Au pupitre : clique le levier de la mule"];
const ANTENNA_STEP: Draft = ["Allumer l'antenne", "Au pupitre : rallume l'antenne"];

/** An objective done by a worker kept at work: get it to work, then let the work go on. */
function workSteps(state: MissionState, objective: Objective): GuideStep[] {
  const work = WORK[objective.id];
  if (!work) {
    return [];
  }
  const working = work.workers.some((worker) => atWork(state, worker));
  const first = work.workers.includes("antenna") ? ANTENNA_STEP : MULE_STEP;
  const going: Draft = [`Laisser le travail avancer ${percent(objective.progress)}`, "Rien à faire : surveille les alertes"];
  return ranked([first, going], working ? 1 : 0);
}

/**
 * The objective of the day in steps: the ones done, the one to do now with its gesture, the ones to come. Once it
 * is done, every step is, and the day only asks to hold until dusk. A day without an objective has no step.
 */
export function objectiveGuide(state: MissionState): Guide {
  const today = state.objectives.find(({ day }) => day === state.day);
  if (!today) {
    return { title: `Jour ${state.day} · Tiens jusqu'au soir`, steps: [] };
  }
  const steps = today.id === "survey" ? canyonSteps(state) : workSteps(state, today);
  const done = today.done ? steps.map((step): GuideStep => ({ ...step, state: "done" })) : steps;
  return { title: `Jour ${state.day} · ${today.label}`, steps: done };
}

/** The step to do now, or null once the objective is done. */
export function currentStep(guide: Guide): GuideStep | null {
  return guide.steps.find(({ state }) => state === "now") ?? null;
}

const MARKS: Readonly<Record<StepState, string>> = { done: "[X]", now: " > ", todo: "[ ]" };

/**
 * The guide as lines for the visor: its title, each step with its mark and its number, the gesture under the one to
 * do now, and a last line once the objective is done.
 */
export function guideLines(guide: Guide): string[] {
  const steps = guide.steps.flatMap(({ label, state, how }, rank) => {
    const line = `${MARKS[state]} ${rank + 1}. ${label}`;
    return state === "now" ? [line, `       ${how}`] : [line];
  });
  const over = guide.steps.length > 0 && currentStep(guide) === null;
  return [guide.title, ...steps, ...(over ? ["Objectif atteint : tiens jusqu'au soir"] : [])];
}
