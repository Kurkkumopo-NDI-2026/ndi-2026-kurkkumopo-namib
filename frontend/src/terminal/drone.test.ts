import { describe, expect, it } from "vitest";
import { CANYON_VIEWS } from "../game/survey";
import { MAST_SPOT } from "../scene/drone";
import { Canvas } from "./canvas";
import { drawDrone, eyeOf, feedTextOf, marksOf } from "./drone";
import { Game } from "./game";

function game(): Game {
  const playing = new Game();
  playing.skip();
  return playing;
}

describe("eyeOf", () => {
  it("looks from the mast over the camp, sweeping with time", () => {
    const playing = game();
    const first = eyeOf(playing);
    playing.run(5);
    expect(first).toMatchObject({ x: MAST_SPOT[0], z: MAST_SPOT[1], range: 46 });
    expect(eyeOf(playing).heading).not.toBe(first.heading);
  });

  it("looks from the drone of the camera, wider", () => {
    const playing = game();
    playing.pickCamera("drone1");
    expect(eyeOf(playing)).toMatchObject({ ...playing.bearingOf("drone1"), range: 60 });
  });
});

describe("marksOf", () => {
  it("shows every view of the canyon and every machine but the one filming", () => {
    const playing = game();
    playing.pickCamera("drone2");
    const chars = marksOf(playing).map((mark) => mark.char);
    expect(chars.filter((char) => char === "◎" || char === "◉")).toHaveLength(CANYON_VIEWS.length);
    expect(chars).toEqual(expect.arrayContaining(["M", "C", "1"]));
    expect(chars).not.toContain("2");
  });

  it("marks the views already photographed", () => {
    const playing = game();
    playing.mission = { ...playing.mission, survey: { ...playing.mission.survey, shots: [0] } };
    expect(marksOf(playing).filter((mark) => mark.char === "◉")).toHaveLength(1);
  });
});

describe("feedTextOf", () => {
  it("writes the texts of the mast camera, on the power of the camp", () => {
    const text = feedTextOf(game());
    expect(text.title).toBe("CAMERA DU MAT · CAMP");
    expect(text.readings).toContain("ALIM CAMP");
    expect(text.menu).toEqual([]);
  });

  it("writes the texts of a drone camera with its battery", () => {
    const playing = game();
    playing.pickCamera("drone1");
    playing.view("Screen_Drone");
    playing.run(10);
    const text = feedTextOf(playing);
    expect(text.title).toMatch(/^CAMERA DRONE 1/);
    expect(text.readings.some((line) => line.startsWith("BATT"))).toBe(true);
  });

  it("gives the height of the survey drone, and none for a drone on the ground", () => {
    const playing = game();
    playing.pickCamera("drone2");
    expect(feedTextOf(playing).readings).toContain("HAUT 0 M");
    playing.pickCamera("drone1");
    playing.view("Screen_Drone");
    playing.run(20);
    expect(feedTextOf(playing).readings.some((line) => /^HAUT \d+ M$/.test(line))).toBe(true);
  });
});

describe("pilot menu", () => {
  it("opens the list of the autopilot over the feed", () => {
    const playing = game();
    playing.pickCamera("drone1");
    playing.view("Screen_Drone");
    playing.run(5);
    playing.pilot("g");
    expect(feedTextOf(playing).menu[0]).toBe("ALLER A :");
  });
});

describe("drawDrone", () => {
  it("draws the ground, with the camera texts when asked", () => {
    const box = { x: 0, y: 0, width: 78, height: 15 };
    const bare = new Canvas(78, 15);
    const dressed = new Canvas(78, 15);
    drawDrone(bare, box, game(), false);
    drawDrone(dressed, box, game(), true);
    expect(bare.plain().join("")).toContain("┼");
    expect(bare.plain()[0]).not.toContain("CAMERA");
    expect(dressed.plain()[0]).toContain("CAMERA DU MAT");
  });
});
