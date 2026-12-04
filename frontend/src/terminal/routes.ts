import { CAMERAS } from "../view/feed";
import type { Game, Result } from "./game";
import { type CallTool, noHeadquarters } from "./headquarters";
import { helpPage, homePage } from "./home";
import { headquartersPage } from "./qg";
import { type PageContext, ROUTES, SCREEN_ROUTES, screenPage, seatPage } from "./pages";

export interface Visit {
  readonly method: string;
  readonly path: string;
  readonly form: URLSearchParams;
}

export interface Reply {
  readonly status: number;
  readonly lines: readonly string[];
}

type Action = (game: Game, visit: Visit) => Result;

function field(visit: Visit, name: string, use: (value: string) => Result): Result {
  const value = visit.form.get(name);
  return value === null || value === "" ? { ok: false, error: `Il manque -d ${name}=…` } : use(value);
}

function talk(game: Game, text: string): Result {
  game.send(text);
  return { ok: true, text: "Message envoyé à MIRA" };
}

function fly(game: Game, visit: Visit): Result {
  if (visit.form.has("camera")) {
    return field(visit, "camera", (value) => look(game, Number(value)));
  }
  if (visit.form.has("vision")) {
    game.switchVision();
    return { ok: true, text: `Vision ${game.vision}` };
  }
  if (visit.form.has("manche")) {
    return field(visit, "manche", (direction) => game.steer(direction));
  }
  return field(visit, "pilote", (key) => game.pilot(key));
}

function look(game: Game, rank: number): Result {
  const camera = CAMERAS[rank - 1];
  if (!camera) {
    return { ok: false, error: `Caméra 1 à ${CAMERAS.length}` };
  }
  game.pickCamera(camera);
  return { ok: true, text: `Caméra ${rank}` };
}

const SCREEN_ACTIONS: Readonly<Record<string, Action>> = {
  pupitre: (game, visit) => field(visit, "commande", (id) => game.work(id)),
  alertes: (game, visit) => field(visit, "choix", (option) => game.choose(Number(option))),
  minitel: (game, visit) => field(visit, "msg", (text) => talk(game, text)),
  drone: fly,
  carte: (game, visit) => field(visit, "touche", (key) => game.mapKey(key)),
};

const SEAT_ACTIONS: Readonly<Record<string, Action>> = {
  passer: (game) => {
    game.skip();
    return { ok: true, text: "Visite passée" };
  },
  menu: (game, visit) => {
    if (visit.method === "POST") {
      return field(visit, "choix", (key) => game.menuChoice(key));
    }
    game.paused = true;
    return { ok: true, text: "Partie en pause" };
  },
  nuit: (game) => {
    game.moveOn();
    return { ok: true, text: "La nuit avance" };
  },
  fin: (game, visit) => field(visit, "choix", (key) => game.endingChoice(key)),
};

const NO_ACTION: Result = { ok: false, error: "Cet écran se lit seulement : rien à envoyer avec -d" };

function routeOf(path: string): string {
  return path.replace(/^\/+|\/+$/g, "");
}

function focus(game: Game, route: string): void {
  const target = SCREEN_ROUTES[route] ?? null;
  if (game.focused !== target) {
    game.view(target);
  }
}

function lost(route: string, context: PageContext): string[] {
  return [`Pas d'écran « /${route} ».`, `Écrans : ${ROUTES.join(" ")}`, `Accueil : curl ${context.url}`, `Aide : curl ${context.url}/aide`, ""];
}

export async function respond(game: Game, visit: Visit, context: PageContext, call: CallTool = noHeadquarters): Promise<Reply> {
  const route = routeOf(visit.path);
  if (route === "") {
    focus(game, route);
    return { status: 200, lines: homePage(game, context) };
  }
  if (route === "aide") {
    return { status: 200, lines: helpPage(context) };
  }
  if (route === "qg") {
    return { status: 200, lines: await headquartersPage(game, visit.method, visit.form, context, call) };
  }
  const seat = SEAT_ACTIONS[route];
  if (seat) {
    return { status: 200, lines: seatPage(game, context, seat(game, visit)) };
  }
  if (!ROUTES.includes(route)) {
    return { status: 404, lines: lost(route, context) };
  }
  focus(game, route);
  const notice = visit.method === "POST" ? (SCREEN_ACTIONS[route] ?? (() => NO_ACTION))(game, visit) : null;
  return { status: 200, lines: screenPage(game, route, context, notice) };
}
