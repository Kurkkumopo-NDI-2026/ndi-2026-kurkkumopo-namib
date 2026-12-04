import type { Game, Result } from "./game";
import { fit } from "./monitor";
import { MAP_KEYS, type PageContext, PILOT_KEYS, seatPage, STICK_WORDS } from "./pages";

const WIDTH = 80;
const LOGO = ["█▀▄▀█ █ █▀█ ▄▀█ █▀▀ █▀▀", "█ ▀ █ █ █▀▄ █▀█ █▄█ ██▄"];
const PITCH = [
  "Stéphane est seul dans le désert du Namib pour un raid de quatre jours.",
  "Du cockpit, suivez-le sur un mur d'écrans, un drone, une carte et un Minitel.",
  "Gérez l'énergie, l'eau, les robots et les crises avec MIRA, l'IA du cockpit.",
];

function commands(url: string): readonly (readonly [string, string])[] {
  return [
    ["Le poste, tout le mur", `curl ${url}`],
    ["Un écran", `curl ${url}/checklist`],
    ["", "et cockpit alertes machines energie minitel"],
    ["", "drone carte pupitre"],
    ["Actionner le pupitre", `curl -d commande=eco ${url}/pupitre`],
    ["Répondre à une crise", `curl -d choix=1 ${url}/alertes`],
    ["Parler à MIRA", `curl -d "msg=etat" ${url}/minitel`],
    ["Le drone en direct", `curl ${url}/drone/live`],
    ["Passer la visite", `curl ${url}/passer`],
    ["Pause et menu", `curl ${url}/menu`],
    ["Piloter le site", `curl ${url}/qg`],
    ["Toutes les commandes", `curl ${url}/aide`],
    ["Sans couleurs", `curl "${url}/?color=0"`],
  ];
}

type Entry = readonly [what: string, command: string];

function sections(url: string): readonly (readonly [string, readonly Entry[]])[] {
  return [
    [
      "LIRE UN ÉCRAN",
      [
        ["Le poste, tout le mur", `curl ${url}`],
        ["Objectifs du raid", `curl ${url}/checklist`],
        ["Santé de Stéphane", `curl ${url}/cockpit`],
        ["Crises en cours", `curl ${url}/alertes`],
        ["Robots et drones", `curl ${url}/machines`],
        ["Bilan électrique", `curl ${url}/energie`],
        ["Conversation avec MIRA", `curl ${url}/minitel`],
        ["Caméras du camp", `curl ${url}/drone`],
        ["Carte et territoire", `curl ${url}/carte`],
        ["Commandes du camp", `curl ${url}/pupitre`],
      ],
    ],
    [
      "AGIR",
      [
        ["Actionner une commande", `curl -d commande=eco ${url}/pupitre`],
        ["Répondre à une crise", `curl -d choix=1 ${url}/alertes`],
        ["Écrire à MIRA", `curl -d "msg=etat" ${url}/minitel`],
        ["Changer de caméra 1-3", `curl -d camera=2 ${url}/drone`],
        ["Vision jour ou nuit", `curl -d vision ${url}/drone`],
        ["Piloter le drone", `curl -d pilote=p ${url}/drone`],
        ["", PILOT_KEYS],
        ["Piloter à la main, 1 s", `curl -d manche=avant ${url}/drone`],
        ...STICK_WORDS.map((words): Entry => ["", words]),
        ["Manier la carte", `curl -d touche=t ${url}/carte`],
        ["", MAP_KEYS],
      ],
    ],
    [
      "PILOTER LA PARTIE DU SITE",
      [
        ["Voir la partie du site", `curl ${url}/qg`],
        ["Lier avec son code", `curl -d code=<code> ${url}/qg`],
        ["Proposer un ordre", `curl -d ordre=demarrer_groupe ${url}/qg`],
        ["", "robots, crises : les commandes sont sur /qg"],
      ],
    ],
    [
      "LA PARTIE",
      [
        ["Passer la visite", `curl ${url}/passer`],
        ["Pause et menu", `curl ${url}/menu`],
        ["Reprendre", `curl -d choix=1 ${url}/menu`],
        ["Passer la nuit", `curl -d suite ${url}/nuit`],
        ["Fin de partie, rejouer", `curl -d choix=1 ${url}/fin`],
        ["Drone en direct, 6 s", `curl ${url}/drone/live`],
        ["Sans couleurs", `curl "${url}/aide?color=0"`],
      ],
    ],
  ];
}

function sgr(color: boolean, code: string, text: string): string {
  return color ? `\u001b[${code}m${text}\u001b[0m` : text;
}

export function welcome(context: PageContext): string[] {
  const { color, url } = context;
  const logo = LOGO.map((line) => `  ${sgr(color, "1;38;5;215", line)}`);
  const title = `  ${sgr(color, "1;38;5;229", "MIRAGE")} ${sgr(color, "38;5;245", "· Kurkkumopo · Nuit de l'Info 2026 · le jeu, en terminal")}`;
  const pitch = PITCH.map((line) => ` ${fit(line, WIDTH - 1)}`);
  const list = commands(url).map(([label, command]) => `   ${label.padEnd(22)}${sgr(color, "38;5;117", fit(command, WIDTH - 25))}`);
  return ["", ...logo, title, "", ...pitch, "", ` ${sgr(color, "1;38;5;229", "COMMANDES")}`, ...list, ""];
}

export function helpPage(context: PageContext): string[] {
  const { color, url } = context;
  const body = sections(url).flatMap(([title, entries]) => [
    ` ${sgr(color, "1;38;5;229", title)}`,
    ...entries.map(([what, command]) => {
      const text = what === "" ? sgr(color, "38;5;245", command) : sgr(color, "38;5;117", fit(command, WIDTH - 27));
      return `   ${what.padEnd(24)}${text}`;
    }),
    "",
  ]);
  const head = `  ${sgr(color, "1;38;5;215", "MIRAGE")} ${sgr(color, "38;5;245", "· toutes les commandes · la ligne À FAIRE guide pas à pas")}`;
  return ["", head, "", ...body];
}

export function homePage(game: Game, context: PageContext, notice: Result | null = null): string[] {
  return [...welcome(context), ...seatPage(game, context, notice)];
}
