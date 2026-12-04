import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { type Autopilot, type MissionState, startMission } from "../game/state";
import { CANYON_VIEWS, flySurvey, type Sight } from "../game/survey";
import { ZONES } from "../game/zones";
import { pilotTarget, pointerOn } from "./pointer";

const flying = flySurvey(startMission(1), 0.01);
const blind: Sight = () => null;

const engaged = (autopilot: Autopilot): MissionState => applyCommand(flying, { type: "autopilot", autopilot });

describe("pilotTarget", () => {
  it("points at the nearest view of the canyon left to photograph, and nowhere once all are taken", () => {
    const [belvedere, seep] = CANYON_VIEWS;
    expect(pilotTarget(flying, blind)).toEqual({ x: belvedere.x, z: belvedere.z, label: "PHOTO BELVEDERE" });
    const shot = { ...flying, survey: { ...flying.survey, shots: [0] } };
    expect(pilotTarget(shot, blind)).toEqual({ x: seep.x, z: seep.z, label: "PHOTO SOURCE" });
    const done = { ...flying, survey: { ...flying.survey, shots: CANYON_VIEWS.map((_, index) => index) } };
    expect(pilotTarget(done, blind)).toBeNull();
  });

  it("points at the zone or the machine of the autopilot instead", () => {
    expect(pilotTarget(engaged({ mode: "goto", zone: "sampling" }), blind)).toEqual({
      x: ZONES.sampling.x,
      z: ZONES.sampling.z,
      label: "SITE DE PRELEVEMENT",
    });
    const follow = engaged({ mode: "follow", machine: "scout" });
    expect(pilotTarget(follow, () => ({ x: 3, z: 4, heading: 0 }))).toEqual({ x: 3, z: 4, label: "CH2019" });
    expect(pilotTarget(follow, blind)).toBeNull();
  });

  it("points nowhere without a survey drone", () => {
    const docked = { ...flying, machines: { ...flying.machines, drone1: { ...flying.machines.drone1, deployed: false } } };
    expect(pilotTarget(docked, blind)).toBeNull();
  });
});

describe("pointerOn", () => {
  it("marks a target in sight where it is", () => {
    expect(pointerOn(0, 0, false, 800, 600)).toMatchObject({ x: 400, y: 300, inside: true });
    expect(pointerOn(0.5, -0.5, false, 800, 600)).toMatchObject({ x: 600, y: 450, inside: true });
  });

  it("pins a target out of the picture to the edge, in its direction", () => {
    const right = pointerOn(3, 0, false, 800, 600);
    expect(right).toMatchObject({ y: 300, inside: false });
    expect(right.angle).toBeCloseTo(0);
    expect(right.x).toBeCloseTo(400 + 0.78 * 400);
    const above = pointerOn(0, 2, false, 800, 600);
    expect(above.y).toBeCloseTo(300 - 0.5 * 300);
    expect(above.angle).toBeCloseTo(-Math.PI / 2);
  });

  it("turns round a target behind the camera, and points down at one right behind", () => {
    const behind = pointerOn(0.2, 0.1, true, 800, 600);
    expect(behind.inside).toBe(false);
    expect(behind.x).toBeLessThan(400);
    expect(behind.y).toBeGreaterThan(300);
    const back = pointerOn(0, 0, true, 800, 600);
    expect(back).toMatchObject({ x: 400, inside: false });
    expect(back.y).toBeCloseTo(300 + 0.5 * 300);
  });
});
