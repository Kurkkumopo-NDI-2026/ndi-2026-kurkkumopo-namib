import type { MissionState } from "../game/state";
import { ANSWERS, type Topic } from "./answers";
import { type Suggestion, suggest } from "./suggestions";
import { isWhatIf, projectionLines, whatIfLines } from "./whatIf";

export type { Topic } from "./answers";

/** What MIRA knows of the mission when she answers. */
export interface MiraContext {
  /** The mission as it stands. */
  readonly mission: MissionState;
  /** Subject of the last advice, or `null` before any. */
  readonly topic: Topic | null;
}

export interface MiraReply {
  /** Sentences, uppercase without accents, wrapped later to fit the tube. */
  readonly lines: readonly string[];
  /** Subject of the last advice once this reply is given. */
  readonly topic: Topic | null;
}

type Intent = Topic | "why" | "todo" | "help" | "projection";

/** Words that give an intent away, compared without accents and with one typo allowed on long words. */
const KEYWORDS: readonly (readonly [Intent, readonly string[]])[] = [
  ["why", ["POURQUOI", "PKOI", "EXPLIQUE"]],
  ["todo", ["AIDE", "PERDU", "CONSEIL", "CONSEILS"]],
  ["help", ["BONJOUR", "SALUT", "HELP", "SOMMAIRE", "GUIDE", "MENU", "COUCOU"]],
  ["projection", ["PROJECTION", "BILAN", "PREVISION", "PROJETTE"]],
  ["alerts", ["ALERTE", "ALERTES", "DANGER", "RISQUE", "PROBLEME", "SERPENT"]],
  ["status", ["ETAT", "STATUT", "EAU", "TEMP", "TEMPERATURE", "SANTE", "HYDRATATION"]],
  ["weather", ["METEO", "TEMPS", "VENT", "CHALEUR", "CHAUD", "SABLE"]],
  ["checklist", ["CHECK", "CHECKLIST", "LISTE", "OBJECTIF", "OBJECTIFS", "MISSION", "PAQUETAGE", "SAC", "MATERIEL"]],
  ["robots", ["ROBOT", "ROBOTS", "MULE", "QRX16", "CH2019", "DRONE", "ECLAIREUR", "SCOUT"]],
  ["energy", ["ENERGIE", "BATTERIE", "SOLAIRE", "EOLIEN", "EOLIENNE", "COURANT", "WATT", "WATTS", "ELECTRICITE"]],
  ["night", ["NUIT", "SOIR", "NOCTURNE"]],
];

const HELP = [
  "TAPE UN MOT, PUIS ENTREE :",
  "AIDE : MON CONSEIL DU MOMENT.",
  "POURQUOI : J'EXPLIQUE CE CONSEIL.",
  "OBJECTIF : LA MISSION DU JOUR.",
  "ETAT : TA SANTE ET LES RESERVES.",
  "ALERTES : LES DANGERS EN COURS.",
  "ROBOTS, ENERGIE, METEO : LEUR ETAT.",
  "CODE : RELIER UNE IA DU QG AU CAMP.",
  "MENU : REVOIR CETTE LISTE.",
];

const UNKNOWN = ["JE N'AI PAS COMPRIS.", "ESSAIE : METEO, ETAT, ALERTES, ROBOTS."];

const NO_CRISIS = ["AUCUNE CRISE N'ATTEND CE CHIFFRE."];

const NO_ADVICE = ["JE NE T'AI ENCORE RIEN CONSEILLE.", "DEMANDE-MOI LA METEO OU TON ETAT."];

/** Uppercase words without accents, as typed on the Minitel. */
export function minitelText(text: string): string {
  return text.normalize("NFD").replaceAll(/[̀-ͯ]/g, "").toUpperCase();
}

function editDistance(a: string, b: string): number {
  let previous = Array.from({ length: b.length + 1 }, (_, index) => index);
  for (let i = 1; i <= a.length; i++) {
    const row = [i];
    for (let j = 1; j <= b.length; j++) {
      row.push(Math.min(previous[j] + 1, row[j - 1] + 1, previous[j - 1] + (a[i - 1] === b[j - 1] ? 0 : 1)));
    }
    previous = row;
  }
  return previous[b.length];
}

const FUZZY_LENGTH = 5;

function matches(word: string, keyword: string): boolean {
  return word === keyword || (keyword.length >= FUZZY_LENGTH && editDistance(word, keyword) <= 1);
}

/** Asked in so many words: what to do now. */
const TODO_PHRASE = "QUOI FAIRE";

function intentOf(input: string): Intent | null {
  if (minitelText(input).includes(TODO_PHRASE)) {
    return "todo";
  }
  const words = minitelText(input).split(/[^A-Z0-9]+/);
  const found = KEYWORDS.find(([, keywords]) => words.some((word) => keywords.some((key) => matches(word, key))));
  return found ? found[0] : null;
}

/**
 * What to do now, on the tube: the most pressing of MIRA's suggestions and how to act on it, or nothing once the
 * mission is over. It asks nothing: the only question to answer by yes or no is the proposal shown, which O and N
 * answer, whatever this says.
 */
export function nowLines(suggestions: readonly Suggestion[]): string[] {
  const top = suggestions.at(0);
  if (!top) {
    return [];
  }
  return [`MAINTENANT : ${top.text}`, ...(top.hint ? [top.hint] : [])].map(minitelText);
}

/** True when a message is a single digit, the way an option of a crisis is answered. */
function isDigit(text: string): boolean {
  return /^\d$/.test(text.trim());
}

/** The answer to the first open crisis a message gives when it is only the number of one of its options. */
export function crisisAnswer(text: string, mission: MissionState): { crisis: number; option: number } | null {
  const crisis = mission.crises.at(0);
  const option = isDigit(text) ? Number(text.trim()) - 1 : -1;
  return crisis && option >= 0 && option < crisis.options.length ? { crisis: crisis.id, option } : null;
}

/**
 * True when what the explorer typed names no subject MIRA knows, nor an option of a crisis: her scripted answer is that
 * she did not understand.
 */
export function isFreeQuestion(input: string): boolean {
  return intentOf(input) === null && !isWhatIf(input) && !isDigit(input);
}

/**
 * Answer of MIRA to what the explorer typed, from the mission as it stands.
 * The one place where a real assistant would answer instead.
 */
export function reply(input: string, context: MiraContext): MiraReply {
  const answer = crisisAnswer(input, context.mission);
  if (isDigit(input) && !answer) {
    return { lines: NO_CRISIS, topic: context.topic };
  }
  if (answer) {
    // The choice and its cost are told as the crisis closes: no need to say them twice.
    return { lines: ["ENTENDU."], topic: context.topic };
  }
  const whatIf = whatIfLines(input, context.mission);
  if (whatIf) {
    return { lines: whatIf.map(minitelText), topic: context.topic };
  }
  const intent = intentOf(input);
  if (intent === null) {
    return { lines: UNKNOWN, topic: context.topic };
  }
  if (intent === "todo") {
    return { lines: nowLines(suggest(context.mission)), topic: context.topic };
  }
  if (intent === "help") {
    return { lines: HELP, topic: context.topic };
  }
  if (intent === "projection") {
    return { lines: projectionLines(context.mission), topic: context.topic };
  }
  if (intent === "why") {
    const why = context.topic ? ANSWERS[context.topic](context.mission).advice.why : NO_ADVICE;
    return { lines: why.map(minitelText), topic: context.topic };
  }
  const { lines, advice } = ANSWERS[intent](context.mission);
  return { lines: [...lines, `CONSEIL : ${advice.text}`].map(minitelText), topic: intent };
}
