import { describe, expect, it } from "vitest";
import { DAY_END } from "../game/state";
import { surveyCamera } from "../view/feed";
import { nightfall, nightfallView } from "../view/nightfall";
import { isRunning } from "../view/tutorial";
import { Game } from "./game";
import { nextStep, ROUTES, screenPage, SCREEN_ROUTES, seatPage } from "./pages";

const URL = "localhost:3000";
const PLAIN = { url: URL, color: false };

function playing(): Game {
  const game = new Game();
  game.skip();
  return game;
}

function withCrisis(): Game {
  const game = playing();
  for (let seconds = 1; seconds < 900 && game.mission.crises.length === 0; seconds += 1) {
    game.run(seconds);
  }
  return game;
}

function widest(lines: readonly string[]): number {
  return Math.max(...lines.map((line) => [...line].length));
}

describe("seatPage", () => {
  it("shows the visor, the wall of screens and what to do next", () => {
    const page = seatPage(new Game(), PLAIN).join("\n");
    expect(page).toContain("JOUR 1 / 4");
    expect(page).toContain("/checklist");
    expect(page).toContain("VUE DRONE");
    expect(page).toContain("CARTE");
    expect(page).toContain("▶ À FAIRE  Visite 1/7");
  });

  it("fits in 80 columns", () => {
    expect(widest(seatPage(playing(), PLAIN))).toBeLessThanOrEqual(80);
  });

  it("colours its text when asked", () => {
    expect(seatPage(new Game(), { url: URL, color: true }).join("")).toContain("\u001b[");
    expect(seatPage(new Game(), PLAIN).join("")).not.toContain("\u001b[");
  });
});

describe("screenPage", () => {
  it("opens every screen in 80 columns, its name marked in the list", () => {
    const game = playing();
    for (const route of ROUTES) {
      const page = screenPage(game, route, PLAIN);
      expect(widest(page)).toBeLessThanOrEqual(80);
      expect(page.join("\n")).toContain(`[${route}]`);
    }
  });

  it("names a route for every screen of the cockpit", () => {
    expect(Object.values(SCREEN_ROUTES)).toHaveLength(8);
  });

  it("tells what each screen lets you do", () => {
    const game = playing();
    expect(screenPage(game, "minitel", PLAIN).join("\n")).toContain(`curl -d "msg=etat" ${URL}/minitel`);
    expect(screenPage(game, "pupitre", PLAIN).join("\n")).toContain(`curl -d commande=<commande> ${URL}/pupitre`);
    expect(screenPage(game, "drone", PLAIN).join("\n")).toContain(`curl -d vision ${URL}/drone`);
    expect(screenPage(game, "alertes", PLAIN).join("\n")).not.toContain("Choisir 1-3");
    expect(screenPage(withCrisis(), "alertes", PLAIN).join("\n")).toContain("Choisir 1-3");
  });

  it("reports how the last command went", () => {
    const game = playing();
    expect(screenPage(game, "pupitre", PLAIN, { ok: true, text: "Groupe : démarrer" }).join("\n")).toContain("✔ Groupe : démarrer");
    expect(screenPage(game, "pupitre", PLAIN, { ok: false, error: "Pas de commande" }).join("\n")).toContain("▲ Pas de commande");
  });
});

describe("nextStep", () => {
  it("walks the whole visit with the commands it shows", () => {
    const game = new Game();
    const acts: readonly ((command: string) => void)[] = [
      () => game.view("Screen_Minitel"),
      () => game.view("Screen_Aux_2"),
      () => game.work("eco"),
      () => game.view("Screen_Alerts"),
      (command) => {
        game.view("Screen_Drone");
        if (command.includes("camera")) {
          game.pickCamera(surveyCamera(game.mission) ?? "drone1");
        }
        game.pilot("c");
      },
      () => game.view("Screen_Map"),
      () => game.send("etat"),
    ];
    acts.forEach((act, step) => {
      game.run(game.seconds + 3);
      const shown = nextStep(game, URL, "");
      expect(shown.title).toMatch(new RegExp(`^Visite ${step + 1}/7`));
      act(shown.command);
    });
    expect(isRunning(game.tutorial)).toBe(false);
  });

  it("asks for the drone camera before its pilot keys during the visit", () => {
    const game = new Game();
    game.tutorial = { ...game.tutorial, step: 4 };
    game.view("Screen_Drone");
    game.run(5);
    const camera = surveyCamera(game.mission);
    expect(nextStep(game, URL, "drone").command).toBe(`curl -d camera=${camera === "drone1" ? 2 : 3} ${URL}/drone`);
    game.pickCamera(camera ?? "drone1");
    expect(nextStep(game, URL, "drone").command).toBe(`curl -d pilote=c ${URL}/drone`);
  });

  it("sends to the alerts during a crisis, then to the choice", () => {
    const game = withCrisis();
    expect(nextStep(game, URL, "").command).toBe(`curl ${URL}/alertes`);
    expect(nextStep(game, URL, "alertes").command).toBe(`curl -d choix=1 ${URL}/alertes`);
  });

  it("turns MIRA's advice into a command of the switchboard", () => {
    const game = playing();
    game.mission = { ...game.mission, machines: { ...game.mission.machines, mule: { ...game.mission.machines.mule, status: "down" } } };
    expect(nextStep(game, URL, "")).toMatchObject({ title: expect.stringMatching(/^MIRA : REPARE/), command: `curl -d commande=reparer ${URL}/pupitre` });
  });

  it("sends to the drone, then to its photo key, while the canyon waits for its photos", () => {
    const game = playing();
    game.view("Screen_Drone");
    game.run(5);
    expect(nextStep(game, URL, "").command).toBe(`curl ${URL}/drone`);
    expect(nextStep(game, URL, "drone").command).toMatch(new RegExp(`^curl -d (camera=\\d|pilote=p) ${URL}/drone$`));
  });

  it("sends to the map, then to its send key, once the canyon is mapped", () => {
    const game = playing();
    game.mission = { ...game.mission, survey: { ...game.mission.survey, shots: [0, 1, 2], analysis: 1 } };
    expect(nextStep(game, URL, "")).toMatchObject({ command: `curl ${URL}/carte` });
    expect(nextStep(game, URL, "carte")).toMatchObject({ command: `curl -d touche=entree ${URL}/carte` });
  });

  it("shows the screen MIRA points at", () => {
    const game = playing();
    game.mission = {
      ...game.mission,
      objectives: game.mission.objectives.map((goal) => ({ ...goal, done: true })),
      resources: { ...game.mission.resources, water: 0.5 },
    };
    expect(nextStep(game, URL, "").command).toBe(`curl ${URL}/cockpit`);
  });

  it("lets time run when nothing is urgent", () => {
    const game = playing();
    game.mission = { ...game.mission, objectives: game.mission.objectives.map((goal) => ({ ...goal, done: true })) };
    expect(nextStep(game, URL, "")).toMatchObject({ command: `curl ${URL}`, note: expect.stringContaining("relancez") });
  });

  it("waits for a choice in the pause menu, and shows it", () => {
    const game = playing();
    game.paused = true;
    expect(nextStep(game, URL, "").command).toBe(`curl -d choix=1 ${URL}/menu`);
    expect(seatPage(game, PLAIN).join("\n")).toContain(`curl -d choix=3 ${URL}/menu`);
  });

  it("goes on through the night, its recap shown", () => {
    const game = playing();
    game.mission = { ...game.mission, minute: DAY_END };
    game.evening = nightfall(game.mission, game.mission);
    game.run(game.seconds + 8);
    expect(nextStep(game, URL, "").command).toBe(`curl -d suite ${URL}/nuit`);
    const recap = nightfallView(game.evening).lines;
    expect(recap.length).toBeGreaterThan(0);
    expect(screenPage(game, "checklist", PLAIN).join("\n")).toContain(recap[0]);
    game.moveOn();
    game.moveOn();
    const title = nightfallView(game.evening).title;
    expect(title.length).toBeGreaterThan(0);
    expect(seatPage(game, PLAIN).join("\n")).toContain(title[0]);
  });

  it("offers to play again at the end, with the ending shown", () => {
    const game = playing();
    game.mission = { ...game.mission, outcome: "won" };
    expect(nextStep(game, URL, "").command).toBe(`curl -d choix=1 ${URL}/fin`);
    expect(seatPage(game, PLAIN).join("\n")).toContain("Rejouer");
  });
});
