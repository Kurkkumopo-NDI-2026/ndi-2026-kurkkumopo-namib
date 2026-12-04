import type { Crisis, CrisisKind, Decision, DecidedBy, KitItem, MissionState } from "../game/state";
import { vigilanceLevel } from "../game/vigilance";
import { minitelText } from "./reply";

/**
 * MIRA on the Minitel around a crisis: what she detected and why it matters, each option with what it costs by
 * tonight, her advice and what happens without an answer; then, once it is closed, what was taken and what it costs.
 */

/** Why a faulty item of the kit matters, out on the sortie. */
const KIT_STAKES: Readonly<Record<KitItem, string>> = {
  water: "Sans eau en sortie, la chaleur te rattrape vite.",
  radio: "Sans radio, plus de contact avec le camp en sortie.",
  phone: "Sans lui, plus de lien avec le QG en sortie.",
  beacon: "Sans balise, personne ne te retrouve si tu te perds.",
  connectors: "Sans le bon câble, rien ne se recharge en sortie.",
};

const STAKES: Readonly<Record<CrisisKind, (state: MissionState) => string>> = {
  sandstorm: () => "Le sable casse ce qui reste dehors : robots, panneaux, éoliennes.",
  snake: () => "Un robot dehors peut être mordu et endommagé.",
  kit: ({ kit }) => (kit.faulty ? KIT_STAKES[kit.faulty] : "Le paquetage de la sortie est incomplet."),
};

/**
 * What MIRA writes as a crisis opens: the problem, each option by its number with its projected cost by tonight, the
 * one she advises, what happens without an answer, and where to answer.
 */
export function briefLines(state: MissionState, crisis: Crisis, costs: readonly string[], advised: number): string[] {
  const seconds = Math.ceil(crisis.secondsLeft);
  const last = crisis.options.length;
  const fallback =
    vigilanceLevel(state) === "alert"
      ? `Sans réponse dans ${seconds} s, ce sera ${last} : ${crisis.options[last - 1].label}.`
      : `Sans réponse dans ${seconds} s, je choisis à ta place.`;
  return [
    `Alerte : ${crisis.title}.`,
    STAKES[crisis.kind](state),
    ...crisis.options.map(({ label }, index) => `${index + 1} : ${label}. Ce soir : ${costs[index]}.`),
    `Je conseille ${advised + 1}.`,
    fallback,
    `Tape le chiffre ici, ou sur l'écran Alertes.`,
  ].map(minitelText);
}

const DECIDERS: Readonly<Record<DecidedBy, (decision: Decision) => readonly string[]>> = {
  explorer: ({ option, label }) => [`Choix ${option + 1} : ${label}.`],
  timeout: ({ option, label, title }) => [
    `Tu n'as pas répondu : ${title}.`,
    `Sans réponse, c'est ${option + 1} : ${label}.`,
  ],
  mira: ({ option, label, title }) => [
    `Tu n'as pas répondu : ${title}.`,
    `J'ai choisi ${option + 1}, le plus sûr : ${label}.`,
  ],
};

/** What MIRA writes once a crisis is closed: what was taken and by whom, and what it costs by tonight as projected. */
export function outcomeLines(decision: Decision, projected: string | undefined): string[] {
  const cost = projected === undefined ? `${decision.cost}.` : `Ce soir : ${projected}.`;
  return [...DECIDERS[decision.by](decision), cost].map(minitelText);
}
