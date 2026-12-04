import { describe, expect, it } from "vitest";
import {
  airborne,
  followSurvey,
  hoverAt,
  LEVEL,
  sceneHeading,
  stepAttitude,
} from "./flight";
import { CANYON, MASSIF } from "../game/relief";
import { ALTITUDE } from "../game/survey";
import type { SurveyPoint } from "./flight";
import type { Motion } from "./routes";
import { heightAt } from "./terrain";

const pad: Motion = { x: 11.4, y: 0.12, z: 8.8, heading: 0, travelled: 0 };
const SURVEY_HEIGHT = ALTITUDE.cruise;
const cruising: Motion = { x: 0, y: SURVEY_HEIGHT, z: 0, heading: 0, travelled: 0 };

/** The motion some seconds later, one frame at a time, the goal kept where it is. */
function chase(from: Motion, goal: SurveyPoint, seconds: number): Motion {
  let motion = from;
  for (let frame = 0; frame < seconds * 30; frame += 1) {
    motion = followSurvey(motion, goal, 1 / 30);
  }
  return motion;
}

describe("sceneHeading", () => {
  it("turns the heading of the survey, from +x towards +z, into the one of the models, from +z towards +x", () => {
    expect(sceneHeading(0)).toBeCloseTo(Math.PI / 2);
    expect(sceneHeading(Math.PI / 2)).toBeCloseTo(0);
    expect(sceneHeading(Math.PI)).toBeCloseTo(-Math.PI / 2);
  });
});

describe("airborne", () => {
  it("tells a drone on its pad from a drone in the air", () => {
    expect(airborne(pad)).toBe(false);
    expect(airborne({ ...pad, y: 2 })).toBe(true);
  });
});

describe("followSurvey", () => {
  const launch = { x: 14, z: 5, heading: -0.9, altitude: SURVEY_HEIGHT };

  it("climbs straight up from the pad before moving away", () => {
    const lifting = followSurvey(pad, launch, 0.2);
    expect(lifting.y).toBeCloseTo(0.92);
    expect([lifting.x, lifting.z, lifting.heading]).toEqual([pad.x, pad.z, pad.heading]);
  });

  it("then reaches the game position at the survey height, facing as the game says", () => {
    const there = chase(pad, launch, 8);
    expect(there.x).toBeCloseTo(14, 2);
    expect(there.z).toBeCloseTo(5, 2);
    expect(there.y).toBeCloseTo(heightAt(14, 5) + SURVEY_HEIGHT);
    expect(there.heading).toBeCloseTo(sceneHeading(-0.9));
    expect(there.travelled).toBeGreaterThan(4);
  });

  it("builds up its speed after the game starts moving the drone, and lets it die down once it stops", () => {
    const steps: number[] = [];
    let motion: Motion = { ...cruising, heading: sceneHeading(0) };
    for (let frame = 1; frame <= 60; frame += 1) {
      const goal = { x: Math.min(frame, 30) * 0.1 * 3.5, z: 0, heading: 0, altitude: SURVEY_HEIGHT };
      const next = followSurvey(motion, goal, 0.1);
      steps.push(next.x - motion.x);
      motion = next;
    }
    expect(steps[1]).toBeGreaterThan(steps[0]);
    expect(steps[10]).toBeGreaterThan(steps[1]);
    expect(steps[29]).toBeCloseTo(0.35, 2);
    expect(steps[31]).toBeLessThan(steps[30]);
    expect(steps[31]).toBeGreaterThan(0.1);
    expect(steps[59]).toBeLessThan(0.01);
  });

  /** The lowest the model went above the ground while the game flew it from a point at 3.5 m/s along x. */
  function lowestOver(startX: number, z: number, metres: number, altitude: number = SURVEY_HEIGHT): number {
    let motion: Motion = { x: startX, y: heightAt(startX, z) + altitude, z, heading: sceneHeading(0), travelled: 0 };
    let lowest = Infinity;
    for (let frame = 1; frame <= (metres / 3.5) * 30; frame += 1) {
      motion = followSurvey(motion, { x: startX + (frame / 30) * 3.5, z, heading: 0, altitude }, 1 / 30);
      lowest = Math.min(lowest, motion.y - heightAt(motion.x, motion.z));
    }
    return lowest;
  }

  it("climbs over the cliffs of the massif without running into them", () => {
    expect(lowestOver(MASSIF.x - 80, MASSIF.z, 80)).toBeGreaterThan(0.9);
  });

  it("flies down into the canyon and out over its wall without sinking into the rock", () => {
    const [x, z] = CANYON.path[4];
    expect(lowestOver(x - 40, z, 80, 4)).toBeGreaterThan(0.9);
    const inside: Motion = { x, y: heightAt(x, z) + 4, z, heading: 0, travelled: 0 };
    const below = chase(inside, { x, z, heading: 0, altitude: 4 }, 3);
    expect(below.y).toBeLessThan(heightAt(x + CANYON.rimHalf + 3, z));
  });

  it("never lags far behind the game position", () => {
    const far = followSurvey(cruising, { x: 30, z: 0, heading: 0, altitude: SURVEY_HEIGHT }, 0.01);
    expect(far.x).toBeCloseTo(22);
  });

  it("turns the short way round", () => {
    const turned = chase({ ...cruising, heading: 3 }, { x: 0, z: 0, heading: sceneHeading(-3), altitude: SURVEY_HEIGHT }, 5);
    expect(Math.cos(turned.heading - -3)).toBeCloseTo(1);
  });

  it("turns to the heading of the game within a fifth of a second, as the mouse turns it", () => {
    const turned = chase(cruising, { x: 0, z: 0, heading: Math.PI / 2 - 0.5, altitude: SURVEY_HEIGHT }, 0.2);
    expect(turned.heading).toBeGreaterThan(0.45);
  });

  it("climbs and comes down to the height the game says, over the sand under it", () => {
    const high = chase(cruising, { x: 0, z: 0, heading: Math.PI / 2, altitude: 30 }, 6);
    expect(high.y).toBeCloseTo(heightAt(0, 0) + 30);
    const low = chase(high, { x: 0, z: 0, heading: Math.PI / 2, altitude: ALTITUDE.floor }, 10);
    expect(low.y).toBeCloseTo(heightAt(0, 0) + ALTITUDE.floor);
  });
});

describe("stepAttitude", () => {
  const still = { x: 0, y: 10, z: 0, heading: 0 };

  it("banks into a turn to the right, right wing down, and to the left the other way", () => {
    const right = stepAttitude(LEVEL, still, { ...still, heading: -0.1 }, 0.1);
    expect(right.roll).toBeGreaterThan(0);
    const left = stepAttitude(LEVEL, still, { ...still, heading: 0.1 }, 0.1);
    expect(left.roll).toBeLessThan(0);
  });

  it("eases the bank, which grows with the turn rate up to a limit", () => {
    const gentle = stepAttitude(LEVEL, still, { ...still, heading: -0.05 }, 0.1);
    const hard = stepAttitude(LEVEL, still, { ...still, heading: -0.1 }, 0.1);
    expect(hard.roll).toBeGreaterThan(gentle.roll);
    let settled = LEVEL;
    for (let frame = 0; frame < 60; frame += 1) {
      settled = stepAttitude(settled, still, { ...still, heading: -1 }, 0.1);
    }
    expect(settled.roll).toBeCloseTo(0.45);
  });

  it("banks into a sideways slide, right wing down to the right", () => {
    const right = stepAttitude(LEVEL, still, { ...still, x: -0.3 }, 0.1);
    expect(right.roll).toBeGreaterThan(0);
    expect(right.speed).toBeCloseTo(0);
    const left = stepAttitude(LEVEL, { ...still, heading: Math.PI / 2 }, { ...still, z: -0.3, heading: Math.PI / 2 }, 0.1);
    expect(left.roll).toBeLessThan(0);
  });

  it("dips the nose as it speeds up forward, and measures its speed along its heading", () => {
    const ahead = stepAttitude(LEVEL, still, { ...still, z: 0.3 }, 0.1);
    expect(ahead.pitch).toBeGreaterThan(0);
    expect(ahead.speed).toBeGreaterThan(0);
    const back = stepAttitude(LEVEL, still, { ...still, z: -0.3 }, 0.1);
    expect(back.pitch).toBeLessThan(0);
    expect(back.speed).toBeLessThan(0);
  });

  it("stays as it is when no time went by", () => {
    const leaning = { roll: 0.2, pitch: 0.1, speed: 3 };
    expect(stepAttitude(leaning, still, still, 0)).toBe(leaning);
  });
});

describe("hoverAt", () => {
  it("bobs and shakes a little, differently for each drone", () => {
    for (let seconds = 0; seconds < 20; seconds += 0.37) {
      const hover = hoverAt(seconds, 0);
      expect(Math.abs(hover.lift)).toBeLessThan(0.21);
      expect(Math.abs(hover.roll)).toBeLessThan(0.015);
      expect(Math.abs(hover.pitch)).toBeLessThan(0.012);
    }
    expect(hoverAt(3, 0)).not.toEqual(hoverAt(3, 10));
  });
});
