import { describe, expect, it } from "vitest";
import { DAY_END } from "../game/state";
import { nightfall } from "../view/nightfall";
import { Game } from "./game";
import { respond, type Visit } from "./routes";

const PLAIN = { url: "https://mirage.test", color: false };

function get(path: string): Visit {
  return { method: "GET", path, form: new URLSearchParams() };
}

function post(path: string, body: string): Visit {
  return { method: "POST", path, form: new URLSearchParams(body) };
}

function playing(): Game {
  const game = new Game();
  game.skip();
  return game;
}

function text(game: Game, visit: Visit): string {
  return respond(game, visit, PLAIN).lines.join("\n");
}

describe("respond", () => {
  it("welcomes on the root and sits the player at the console", () => {
    const game = new Game();
    expect(text(game, get("/"))).toContain("COMMANDES");
    expect(game.focused).toBeNull();
  });

  it("opens a screen by its path and looks at it", () => {
    const game = new Game();
    const reply = respond(game, get("/energie/"), PLAIN);
    expect(reply.status).toBe(200);
    expect(game.focused).toBe("Screen_Aux_2");
  });

  it("gives every command on /aide", () => {
    expect(text(new Game(), get("/aide"))).toContain("LIRE UN ÉCRAN");
  });

  it("answers an unknown path with the list of screens", () => {
    const reply = respond(new Game(), get("/quiz"), PLAIN);
    expect(reply.status).toBe(404);
    expect(reply.lines.join("\n")).toContain("checklist");
  });

  it("works a control of the console", () => {
    const game = playing();
    expect(text(game, post("/pupitre", "commande=eco"))).toContain("✔ ");
    expect(game.mission.modes.economy).toBe(true);
  });

  it("asks for what a form is missing", () => {
    expect(text(playing(), post("/pupitre", ""))).toContain("Il manque -d commande=…");
    expect(text(playing(), post("/pupitre", "commande="))).toContain("Il manque -d commande=…");
  });

  it("reads a screen without an action", () => {
    expect(text(playing(), post("/checklist", "x=1"))).toContain("rien à envoyer");
  });

  it("answers a crisis and talks to MIRA", () => {
    expect(text(playing(), post("/alertes", "choix=1"))).toContain("Aucune décision");
    const game = playing();
    expect(text(game, post("/minitel", "msg=etat"))).toContain("Message envoyé à MIRA");
  });

  it("picks a camera, a vision and gives orders to the pilot", () => {
    const game = playing();
    expect(text(game, post("/drone", "camera=2"))).toContain("Caméra 2");
    expect(game.camera).toBe("drone1");
    expect(text(game, post("/drone", "camera=9"))).toContain("Caméra 1 à 3");
    expect(text(game, post("/drone", "vision"))).toContain("Vision ");
    expect(text(game, post("/drone", "pilote=c"))).toContain("Ordre donné au drone");
  });

  it("moves the map with its keys", () => {
    expect(text(playing(), post("/carte", "touche=t"))).toContain("Carte mise à jour");
  });

  it("skips the visit and pauses, then resumes from the menu", () => {
    const game = new Game();
    expect(text(game, get("/passer"))).toContain("Visite passée");
    expect(text(game, get("/menu"))).toContain("la partie est figée");
    expect(game.paused).toBe(true);
    text(game, post("/menu", "choix=1"));
    expect(game.paused).toBe(false);
  });

  it("goes on through the night", () => {
    const game = playing();
    game.mission = { ...game.mission, minute: DAY_END };
    game.evening = nightfall(game.mission, game.mission);
    expect(text(game, post("/nuit", "suite"))).toContain("La nuit avance");
  });

  it("takes a choice at the end of the game", () => {
    const game = playing();
    game.mission = { ...game.mission, outcome: "lost" };
    expect(text(game, post("/fin", "choix=9"))).toContain("Pas de choix 9");
  });

  it("does not look again at the screen already in view", () => {
    const game = playing();
    text(game, get("/minitel"));
    const said = game.conversation;
    text(game, get("/minitel"));
    expect(game.conversation).toBe(said);
  });
});
