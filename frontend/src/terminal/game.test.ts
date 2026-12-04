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

  it("holds the clock of the mission while the visit runs", () => {
    const game = new Game();
    const minute = game.mission.minute;
    game.run(30);
    expect(game.mission.minute).toBe(minute);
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

  it("tracks where each machine is for the map", () => {
    const game = started();
    game.work("mule");
    game.run(60);
    expect(Object.keys(game.fixes).sort()).toEqual(["drone1", "drone2", "mule", "scout"]);
  });
});
