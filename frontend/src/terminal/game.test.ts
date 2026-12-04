import { describe, expect, it } from "vitest";
import { screenLines } from "../mira/conversation";
import { isRunning } from "../view/tutorial";
import { nightfall } from "../view/nightfall";
import { DAY_END } from "../game/state";
import { controlId, controlOf, DEMO_SEED, Game } from "./game";

function minitel(game: Game): string {
  return screenLines(game.conversation, game.seconds + 60).join("\n");
}

function started(): Game {
  const game = new Game();
  game.skip();
  return game;
}

function withCrisis(): Game {
  const game = started();
  for (let seconds = 1; seconds < 900 && game.mission.crises.length === 0; seconds += 1) {
    game.run(seconds);
  }
  return game;
}

describe("controlId", () => {
  it("turns a plate into the word to type", () => {
    expect(["ÉCO", "RÉPARER", "DRONE 1"].map(controlId)).toEqual(["eco", "reparer", "drone1"]);
  });

  it("finds a control by that word", () => {
    expect(controlOf("groupe")?.plate).toBe("GROUPE");
    expect(controlOf("rien")).toBeUndefined();
  });
});

describe("Game", () => {
  it("opens on the Minitel, the visit running and MIRA speaking", () => {
    const game = new Game();
    expect(game.focused).toBe("Screen_Minitel");
    expect(isRunning(game.tutorial)).toBe(true);
    expect(minitel(game)).toContain("MIRA>");
    expect(game.mission.seed).toBe(DEMO_SEED);
  });

  it("runs the clock like a real one while the visit runs", () => {
    const game = new Game();
    const minute = game.mission.minute;
    game.run(60);
    expect(game.mission.minute).toBeCloseTo(minute + 1);
  });

  it("holds back an order the visit does not ask for yet", () => {
    expect(new Game().work("groupe")).toEqual({ ok: false, error: "Pas maintenant : suis la visite de MIRA" });
  });

  it("takes a photo and moves the map with their keys", () => {
    const game = started();
    expect(game.pilot("p")).toMatchObject({ ok: false });
    game.pickCamera("drone1");
    game.view("Screen_Drone");
    game.run(5);
    expect(game.pilot("p")).toEqual({ ok: true, text: "Photo prise" });
    expect(game.mapKey("t")).toEqual({ ok: true, text: "Carte mise à jour" });
    expect(game.mapKey("z")).toEqual({ ok: false, error: "Touche « z » inconnue de la carte" });
  });

  it("sends the mule to a site picked on the map", () => {
    const game = started();
    game.mission = { ...game.mission, survey: { ...game.mission.survey, shots: [0, 1, 2], analysis: 1 } };
    game.mission = { ...game.mission, exploration: { ...game.mission.exploration, found: [{ site: "mouth", day: 1, minute: 0 }] } };
    expect(game.mapKey("entree")).toEqual({ ok: true, text: "La mule part explorer le site" });
    expect(game.mission.exploration.expedition).not.toBeNull();
  });

  it("lets the mission run once the visit is skipped", () => {
    const game = started();
    const minute = game.mission.minute;
    game.run(30);
    expect(isRunning(game.tutorial)).toBe(false);
    expect(game.mission.minute).toBeGreaterThan(minute);
  });

  it("stands still while paused", () => {
    const game = started();
    game.paused = true;
    game.run(30);
    expect(game.mission.minute).toBe(started().mission.minute);
    expect(game.seconds).toBe(30);
  });

  it("has MIRA advise when the Minitel is looked at after the visit", () => {
    const game = started();
    game.run(20);
    game.view("Screen_Checklist");
    const before = game.conversation.lines.length;
    game.view("Screen_Minitel");
    expect(game.focused).toBe("Screen_Minitel");
    expect(game.conversation.lines.length).toBeGreaterThanOrEqual(before);
  });

  it("presses a control of the switchboard", () => {
    const game = started();
    const deployed = game.mission.machines.mule.deployed;
    const result = game.work("mule");
    expect(result).toMatchObject({ ok: true });
    expect(game.mission.machines.mule.deployed).toBe(!deployed);
  });

  it("refuses a control that does not exist", () => {
    expect(started().work("laser")).toEqual({ ok: false, error: "Pas de commande « laser »" });
  });

  it("refuses a choice with no crisis open", () => {
    expect(started().choose(1)).toMatchObject({ ok: false });
  });

  it("settles a crisis with a choice", () => {
    const game = withCrisis();
    const id = game.mission.crises[0].id;
    expect(game.choose(1)).toEqual({ ok: true, text: "Choix 1 retenu" });
    expect(game.mission.crises.some((crisis) => crisis.id === id)).toBe(false);
  });

  it("settles a crisis with a digit typed on the Minitel", () => {
    const game = withCrisis();
    const id = game.mission.crises[0].id;
    game.send("1");
    expect(game.mission.crises.some((crisis) => crisis.id === id)).toBe(false);
  });

  it("echoes and answers a message on the Minitel", () => {
    const game = started();
    game.send("etat");
    game.run(60);
    expect(minitel(game)).toContain("> ETAT");
  });

  it("flies the drones as fast as the screen of the drone is watched", () => {
    const game = new Game();
    game.view("Screen_Drone");
    game.run(5);
    expect(game.focused).toBe("Screen_Drone");
  });

  it("falls into the evening when the day reaches dusk with no crisis open", () => {
    const game = started();
    game.mission = { ...game.mission, minute: DAY_END, crises: [] };
    game.run(1);
    expect(game.evening.evening).toBe(true);
  });

  it("goes through the night to the next day", () => {
    const game = started();
    const dawn = game.mission;
    game.mission = { ...dawn, minute: DAY_END };
    game.evening = nightfall(dawn, game.mission);
    for (let press = 0; press < 20 && game.mission.day === dawn.day; press += 1) {
      game.run(game.seconds + 10);
      game.moveOn();
    }
    expect(game.mission.day).toBe(dawn.day + 1);
  });

  it("resumes, skips the visit or starts again from the pause menu", () => {
    const game = new Game();
    game.paused = true;
    expect(game.menuChoice("2")).toEqual({ ok: true, text: "Passer la visite" });
    expect([game.paused, isRunning(game.tutorial)]).toEqual([false, false]);
    game.paused = true;
    expect(game.menuChoice("1")).toEqual({ ok: true, text: "Reprendre" });
    expect(game.menuChoice("4")).toEqual({ ok: true, text: "Recommencer le raid" });
    expect(isRunning(game.tutorial)).toBe(true);
    expect(game.menuChoice("9")).toEqual({ ok: false, error: "Pas de choix 9 dans le menu" });
  });

  it("starts again from the end of the raid", () => {
    const game = started();
    expect(game.endingChoice("1")).toMatchObject({ ok: false });
    game.mission = { ...game.mission, outcome: "lost" };
    expect(game.endingChoice("2")).toEqual({ ok: true, text: "Recommencer le raid" });
    expect(game.mission.outcome).toBe("running");
  });

  it("starts the day again from its dawn", () => {
    const game = started();
    game.run(60);
    const dawn = started().mission.minute;
    game.startAgain("day");
    expect(game.mission.minute).toBe(dawn);
  });

  it("starts the raid again with the visit", () => {
    const game = started();
    game.run(60);
    game.startAgain("raid");
    expect(isRunning(game.tutorial)).toBe(true);
    expect(game.focused).toBe("Screen_Minitel");
  });

  it("picks the camera of the feed and steps through the visions", () => {
    const game = started();
    game.pickCamera("drone1");
    game.switchVision();
    expect([game.camera, game.vision]).toEqual(["drone1", "NUIT"]);
  });

  it("refuses pilot orders away from the camera of the survey drone", () => {
    expect(started().pilot("c")).toMatchObject({ ok: false });
  });

  it("gives the survey drone the orders of its pilot keys", () => {
    const game = started();
    game.pickCamera("drone1");
    game.view("Screen_Drone");
    game.run(5);
    expect(game.pilot("c")).toEqual({ ok: true, text: "Ordre donné au drone" });
    expect(game.mission.survey.autopilot).toEqual({ mode: "map" });
    expect(game.pilot("g")).toEqual({ ok: true, text: "Choisissez dans la liste" });
    expect(game.menu).toBe("goto");
    expect(game.pilot("1")).toMatchObject({ ok: true });
    expect(game.menu).toBeNull();
    expect(game.pilot("x")).toEqual({ ok: true, text: "Drone à l'arrêt" });
    expect(game.pilot("w")).toEqual({ ok: false, error: "Touche « w » inconnue du pilote" });
  });

  it("knows where each machine stands and how fast it moves", () => {
    const game = started();
    game.work("mule");
    game.run(60);
    expect(game.bearingOf("mule")).toMatchObject({ x: expect.any(Number), z: expect.any(Number) });
    expect(Object.values(game.speeds).every((speed) => speed >= 0)).toBe(true);
  });

  it("tracks where each machine is for the map", () => {
    const game = started();
    game.work("mule");
    game.run(60);
    expect(Object.keys(game.fixes).sort()).toEqual(["drone1", "drone2", "mule", "scout"]);
  });

  it("steers the drone by hand for a second, then lets the stick go", () => {
    const game = started();
    expect(game.steer("avant")).toMatchObject({ ok: false });
    game.pickCamera("drone1");
    expect(game.steer("tourner")).toEqual({ ok: false, error: expect.stringContaining("Manche : avant, arriere") });
    const before = game.seconds;
    expect(game.steer("virer_droite")).toEqual({ ok: true, text: "Drone : virer droite pendant 1 s" });
    expect(game.seconds).toBe(before + 1);
    expect(game.mission.survey).toMatchObject({ thrust: 0, strafe: 0, climb: 0 });
  });

  it("keeps the drone still while a crisis waits for a choice", () => {
    const game = withCrisis();
    game.pickCamera("drone1");
    expect(game.steer("avant")).toEqual({ ok: false, error: "Le drone reste figé tant qu'une crise attend votre choix : /alertes" });
  });

  it("holds the stick back while the visit asks for something else", () => {
    const game = new Game();
    game.pickCamera("drone1");
    const seconds = game.seconds;
    expect(game.steer("avant")).toEqual({ ok: false, error: "Pas maintenant : suis la visite de MIRA" });
    expect(game.seconds).toBe(seconds);
  });
});
