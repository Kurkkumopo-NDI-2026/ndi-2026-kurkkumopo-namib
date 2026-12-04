import type { Crisis, Decision, DecidedBy } from "../game/state";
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

/** A row of the block: the text, and the cost after it when both hold on the row. */
function row(text: string, cost: string): string {
  const line = minitelText(text);
  const both = `${line} (${cost})`;
  return both.length <= ROW_CHARS ? both : clip(line, ROW_CHARS);
}

/** The keys that answer: "1 OU 2", "1, 2 OU 3". */
function keys(count: number): string {
  const digits = Array.from({ length: count }, (_, index) => `${index + 1}`);
  return `${digits.slice(0, -1).join(", ")} OU ${digits.at(-1)}`;
}

/**
 * What MIRA writes as a crisis opens, each line on one row of the tube: the crisis, each option by its number with
 * its energy by tonight when it holds, then what to type, her advice and the seconds left.
 */
export function briefLines(crisis: Crisis, costs: readonly string[], advised: number): string[] {
  const seconds = Math.ceil(crisis.secondsLeft);
  return [
    clip(`!! ${minitelText(crisis.title)}`, ROW_CHARS),
    ...crisis.options.map(({ label }, index) => row(`${index + 1} : ${headOf(label)}`, costs[index].split(", ")[0])),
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
  const cost = projected === undefined ? `${decision.cost}.` : `Ce soir : ${projected}.`;
  return [...DECIDERS[decision.by](decision), cost].map(minitelText);
}
