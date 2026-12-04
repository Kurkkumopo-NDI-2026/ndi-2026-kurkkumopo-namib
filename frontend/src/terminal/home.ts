import type { Game, Result } from "./game";
import { fit } from "./monitor";
import { type PageContext, seatPage } from "./pages";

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
    ["Sans couleurs", `curl "${url}/?color=0"`],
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

export function homePage(game: Game, context: PageContext, notice: Result | null = null): string[] {
  return [...welcome(context), ...seatPage(game, context, notice)];
}
