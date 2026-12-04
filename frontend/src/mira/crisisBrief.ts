import { KIT_FIX_MINUTES, KIT_LEFT_PACE } from "../game/kit";
import { SNAKE_DRONE_COST, SNAKE_HARM_CHANCE, SNAKE_MINUTES } from "../game/snake";
import type { Crisis, CrisisKind, Decision, DecidedBy } from "../game/state";
import { clip } from "../view/pages";
import { COLUMNS } from "./conversation";
import { minitelText } from "./reply";

/**
 * MIRA on the Minitel around a crisis: a short block as it opens, then, once it is closed, what was taken and what it
 * costs.
 */

/** Widest sentence of MIRA that holds on one row of the tube, after her "MIRA> ". */
export const ROW_CHARS = COLUMNS - "MIRA> ".length;

/** The head of a label, before its details: "Tout mettre à l'abri : rappeler…" gives "Tout mettre à l'abri". */
const headOf = (label: string): string => label.split(" : ")[0];

/** What each option costs, in a few words that hold on a row: the whole sentence is on the Alerts screen. */
const STAKES: Readonly<Record<CrisisKind, readonly string[]>> = {
  sandstorm: ["TRAVAIL ARRETE", "ROBOTS EN RISQUE", "ROBOTS ET CAMP EN RISQUE"],
  kit: [`DEPART ${KIT_FIX_MINUTES} MIN PLUS TARD`, `TRAVAIL ${Math.round(100 - KIT_LEFT_PACE * 100)} % PLUS LENT`],
  snake: [
    `ROBOTS AU CAMP ${SNAKE_MINUTES} MIN`,
    `${SNAKE_DRONE_COST} % DE BATTERIE D'UN DRONE`,
    `${Math.round(SNAKE_HARM_CHANCE * 100)} % DE RISQUE PAR ROBOT`,
  ],
};

/** True for an energy by tonight that changes nothing: "+0.0 KWH" tells nothing of what a choice costs. */
const isNil = (energy: string): boolean => Number.parseFloat(energy) === 0;

/** The row under an option: what it costs, and its energy by tonight when it changes and both hold on the row. */
function stakeRow(stake: string, energy: string): string {
  const both = `-> ${stake}, ${energy}`;
  return isNil(energy) || both.length > ROW_CHARS ? `-> ${stake}` : both;
}

/** The keys that answer: "1 OU 2", "1, 2 OU 3". */
function keys(count: number): string {
  const digits = Array.from({ length: count }, (_, index) => `${index + 1}`);
  return `${digits.slice(0, -1).join(", ")} OU ${digits.at(-1)}`;
}

/**
 * What MIRA writes as a crisis opens, each line on one row of the tube: the crisis, each option by its number with
 * what it costs on the row under it, then what to type, her advice and the seconds left.
 */
export function briefLines(crisis: Crisis, costs: readonly string[], advised: number): string[] {
  const seconds = Math.ceil(crisis.secondsLeft);
  return [
    clip(`!! ${minitelText(crisis.title)}`, ROW_CHARS),
    ...crisis.options.flatMap(({ label }, index) => [
      clip(minitelText(`${index + 1} : ${headOf(label)}`), ROW_CHARS),
      stakeRow(STAKES[crisis.kind][index], costs[index].split(", ")[0]),
    ]),
    `TAPE ${keys(crisis.options.length)} - CONSEIL ${advised + 1} - ${seconds} S`,
  ];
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
  // An energy that does not move is left out: with nothing else projected, the cost is the one the option states.
  const effects = (projected ?? "").split(", ").filter((effect, index) => effect !== "" && !(index === 0 && isNil(effect)));
  const cost = effects.length === 0 ? `${decision.cost}.` : `Ce soir : ${effects.join(", ")}.`;
  return [...DECIDERS[decision.by](decision), cost].map(minitelText);
}
