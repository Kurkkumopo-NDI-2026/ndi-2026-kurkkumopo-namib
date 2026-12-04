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

async function text(game: Game, visit: Visit): Promise<string> {
  return (await respond(game, visit, PLAIN)).lines.join("\n");
}

describe("respond", () => {
  it("welcomes on the root and sits the player at the console", async () => {
    const game = new Game();
    expect(await text(game, get("/"))).toContain("COMMANDES");
    expect(game.focused).toBeNull();
  });

  it("opens a screen by its path and looks at it", async () => {
    const game = new Game();
    const reply = await respond(game, get("/energie/"), PLAIN);
    expect(reply.status).toBe(200);
    expect(game.focused).toBe("Screen_Aux_2");
  });

  it("gives every command on /aide", async () => {
    expect(await text(new Game(), get("/aide"))).toContain("LIRE UN ÉCRAN");
  });

  it("shows the link to the game of the site on /qg", async () => {
    expect(await text(new Game(), get("/qg"))).toContain("LIAISON QG");
  });

  it("answers an unknown path with the list of screens", async () => {
    const reply = await respond(new Game(), get("/quiz"), PLAIN);
    expect(reply.status).toBe(404);
    expect(reply.lines.join("\n")).toContain("checklist");
  });

  it("works a control of the console", async () => {
    const game = playing();
    expect(await text(game, post("/pupitre", "commande=eco"))).toContain("✔ ");
    expect(game.mission.modes.economy).toBe(true);
  });

  it("asks for what a form is missing", async () => {
    expect(await text(playing(), post("/pupitre", ""))).toContain("Il manque -d commande=…");
    expect(await text(playing(), post("/pupitre", "commande="))).toContain("Il manque -d commande=…");
  });

  it("reads a screen without an action", async () => {
    expect(await text(playing(), post("/checklist", "x=1"))).toContain("rien à envoyer");
  });

  it("answers a crisis and talks to MIRA", async () => {
    expect(await text(playing(), post("/alertes", "choix=1"))).toContain("Aucune décision");
    const game = playing();
    expect(await text(game, post("/minitel", "msg=etat"))).toContain("Message envoyé à MIRA");
  });

  it("picks a camera, a vision and gives orders to the pilot", async () => {
    const game = playing();
    expect(await text(game, post("/drone", "camera=2"))).toContain("Caméra 2");
    expect(game.camera).toBe("drone1");
    expect(await text(game, post("/drone", "camera=9"))).toContain("Caméra 1 à 3");
    expect(await text(game, post("/drone", "vision"))).toContain("Vision ");
    expect(await text(game, post("/drone", "pilote=c"))).toContain("Ordre donné au drone");
    expect(await text(game, post("/drone", "manche=monter"))).toContain("Drone : monter pendant 1 s");
  });

  it("moves the map with its keys", async () => {
    expect(await text(playing(), post("/carte", "touche=t"))).toContain("Carte mise à jour");
  });

  it("skips the visit and pauses, then resumes from the menu", async () => {
    const game = new Game();
    expect(await text(game, get("/passer"))).toContain("Visite passée");
    expect(await text(game, get("/menu"))).toContain("la partie est figée");
    expect(game.paused).toBe(true);
    await text(game, post("/menu", "choix=1"));
    expect(game.paused).toBe(false);
  });

  it("goes on through the night", async () => {
    const game = playing();
    game.mission = { ...game.mission, minute: DAY_END };
    game.evening = nightfall(game.mission, game.mission);
    expect(await text(game, post("/nuit", "suite"))).toContain("La nuit avance");
  });

  it("takes a choice at the end of the game", async () => {
    const game = playing();
    game.mission = { ...game.mission, outcome: "lost" };
    expect(await text(game, post("/fin", "choix=9"))).toContain("Pas de choix 9");
  });

  it("does not look again at the screen already in view", async () => {
    const game = playing();
    await text(game, get("/minitel"));
    const said = game.conversation;
    await text(game, get("/minitel"));
    expect(game.conversation).toBe(said);
  });
});
