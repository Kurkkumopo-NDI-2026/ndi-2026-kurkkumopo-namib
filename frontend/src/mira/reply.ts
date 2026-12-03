import type { MissionState } from "../game/state";
import { weatherOf } from "../game/weather";
import { formatClock } from "../view/hud";

/** Subjects on which MIRA gives advice, that "pourquoi" can explain afterwards. */
export type Topic = "status" | "weather" | "checklist" | "alerts" | "robots";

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

type Intent = Topic | "why" | "help";

/** Words that give an intent away, compared without accents and with one typo allowed on long words. */
const KEYWORDS: readonly (readonly [Intent, readonly string[]])[] = [
  ["why", ["POURQUOI", "PKOI", "EXPLIQUE"]],
  ["help", ["BONJOUR", "SALUT", "AIDE", "HELP", "SOMMAIRE", "GUIDE", "MENU", "COUCOU"]],
  ["alerts", ["ALERTE", "ALERTES", "SERPENT", "DANGER", "RISQUE"]],
  ["status", ["ETAT", "STATUT", "EAU", "TEMP", "TEMPERATURE", "ENERGIE", "SANTE", "HYDRATATION", "BATTERIE"]],
  ["weather", ["METEO", "TEMPS", "VENT", "CHALEUR", "CHAUD", "SABLE"]],
  ["checklist", ["CHECK", "CHECKLIST", "LISTE", "PAQUETAGE", "SAC", "MATERIEL"]],
  ["robots", ["ROBOT", "ROBOTS", "MULE", "QRX16", "CH2019", "DRONE", "ECLAIREUR", "SCOUT"]],
];

const HELP = ["BONJOUR STEPHANE. DEMANDE-MOI :", "ETAT, METEO, CHECK-LIST, ALERTES, ROBOTS,", "OU POURQUOI APRES UN CONSEIL."];

const UNKNOWN = ["JE N'AI PAS COMPRIS.", "ESSAIE : METEO, ETAT, ALERTES, ROBOTS."];

const NO_ADVICE = ["JE NE T'AI ENCORE RIEN CONSEILLE.", "DEMANDE-MOI LA METEO OU TON ETAT."];

/** Values of the sample pages of the cockpit. */
const ANSWERS: Readonly<Record<Exclude<Topic, "weather">, readonly string[]>> = {
  status: [
    "EAU CAMP 318 L. GOURDES 12 L.",
    "TEMP CORPORELLE 37.9 C. HYDRATATION FAIBLE.",
    "BATTERIES 74 %. SOLAIRE 2.1 KW.",
    "CONSEIL : BOIS 50 CL MAINTENANT.",
  ],
  checklist: [
    "RAID DUNE 7, DEPART 05:30. A REGLER :",
    "ABRI DE SURVIE NON SANGLE.",
    "BALISE PILE 34 %, A CHANGER.",
    "CONSEIL : CHANGE LA PILE AVANT DE PARTIR.",
  ],
  alerts: [
    "05:12 CH2019 : SERPENT AU NORD-EST.",
    "05:09 COCKPIT : RISQUE COUP DE CHALEUR.",
    "CONSEIL : REPORTER LE DEPART.",
  ],
  robots: [
    "MULE QRX16 : CHARGEE 58 / 70 KG.",
    "ECLAIREUR CH2019 : RONDE AU NORD-EST.",
    "DRONE : EN VOL AU-DESSUS DU CAMP.",
    "CONSEIL : GARDE LA MULE LOIN DU SERPENT.",
  ],
};

const REASONS: Readonly<Record<Topic, readonly string[]>> = {
  status: ["A 37.9 C ET HYDRATATION FAIBLE,", "TU ES A UN PAS DU COUP DE CHALEUR."],
  weather: ["AU-DELA DE 40 C, LE SOL BRULE", "ET TU PERDS PLUS D'UN LITRE D'EAU PAR HEURE."],
  checklist: ["SANS BALISE, LE QG NE PEUT PAS", "TE RETROUVER EN CAS DE CHUTE."],
  alerts: ["SERPENT SUR LA ROUTE ET CORPS EN SURCHAUFFE :", "MIEUX VAUT PARTIR QUAND CA SE CALME."],
  robots: ["CH2019 A VU UN SERPENT AU NORD-EST.", "LA MULE PORTE TON EAU : PAS DE RISQUE."],
};

const HOT_AIR = 40;

function weatherLines(mission: MissionState): string[] {
  const weather = weatherOf(mission);
  return [
    `${formatClock(mission.minute)} AIR ${weather.air} C, SOL ${weather.ground} C.`,
    `VENT ${weather.wind} KM/H, HYGRO ${weather.humidity} %.`,
    "VENT DE SABLE ATTENDU VERS 16:00.",
    weather.air > HOT_AIR ? "CONSEIL : RESTE A L'OMBRE." : "CONSEIL : MARCHE AVANT LA CHALEUR.",
  ];
}

/** Uppercase words without accents, as typed on the Minitel. */
export function minitelText(text: string): string {
  return text
    .normalize("NFD")
    .replaceAll(/[̀-ͯ]/g, "")
    .toUpperCase();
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

function intentOf(input: string): Intent | null {
  const words = minitelText(input).split(/[^A-Z0-9]+/);
  const found = KEYWORDS.find(([, keywords]) => words.some((word) => keywords.some((key) => matches(word, key))));
  return found ? found[0] : null;
}

/** Scripted answer of MIRA to what the explorer typed. The one place where a real assistant would answer instead. */
export function reply(input: string, context: MiraContext): MiraReply {
  const intent = intentOf(input);
  if (intent === null) {
    return { lines: UNKNOWN, topic: context.topic };
  }
  if (intent === "help") {
    return { lines: HELP, topic: context.topic };
  }
  if (intent === "why") {
    return { lines: context.topic ? REASONS[context.topic] : NO_ADVICE, topic: context.topic };
  }
  return { lines: intent === "weather" ? weatherLines(context.mission) : ANSWERS[intent], topic: intent };
}
