import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type Camp, startMission } from "../game/state";
import { CAMP_LAYOUT } from "./assets";
import {
  gazeAt,
  gimbalTilt,
  MAST_EYE,
  MAST_SPOT,
  mastSweep,
  mastTarget,
  mastView,
  newsOf,
  onboardView,
  turnMast,
  type View,
} from "./drone";
import type { Drawn } from "./outdoor";
import { heightAt } from "./terrain";

/** Which way a view looks, as a unit vector. */
function forward(view: View): Vector3 {
  const camera = new PerspectiveCamera();
  camera.quaternion.copy(view.quaternion);
  return camera.getWorldDirection(new Vector3());
}

/** The up of the picture of a view, as a unit vector. */
function up(view: View): Vector3 {
  return new Vector3(0, 1, 0).applyQuaternion(view.quaternion);
}

describe("newsOf", () => {
  const before = startMission(1);
  const camp = (change: Partial<Camp>) => ({ ...before, camp: { ...before.camp, ...change } });

  it("tells nothing when nothing changed", () => {
    expect(newsOf(before, { ...before, minute: 400 })).toBeNull();
  });

  it("points at a machine that left or came back", () => {
    const launched = { ...before, machines: { ...before.machines, mule: { ...before.machines.mule, deployed: true } } };
    expect(newsOf(before, launched)).toEqual({ machine: "mule" });
    expect(newsOf(launched, before)).toEqual({ machine: "mule" });
  });

  it("points at the panels when they fold or get sanded, at the turbines when braked or broken", () => {
    const panels = { spot: [-10, -7], name: "PANNEAUX SOLAIRES" };
    const turbines = { spot: [-16.5, 2], name: "EOLIENNES" };
    expect(newsOf(before, camp({ panelsFolded: true }))).toEqual(panels);
    expect(newsOf(before, camp({ panelsSanded: true }))).toEqual(panels);
    expect(newsOf(before, camp({ turbinesBraked: true }))).toEqual(turbines);
    expect(newsOf(before, camp({ turbinesBroken: true }))).toEqual(turbines);
  });
});

describe("the mast camera", () => {
  it("sits just above the weather mast of the camp", () => {
    const mast = CAMP_LAYOUT.find((placement) => placement.model === "weather-mast");
    expect([mast?.x, mast?.z]).toEqual([...MAST_SPOT]);
    expect(MAST_EYE[1] - heightAt(...MAST_SPOT)).toBeGreaterThan(4.1);
  });

  it("aims at a point by its heading and its pitch", () => {
    expect(gazeAt([0, 0, 0], [1, 0, 0])).toEqual({ yaw: Math.PI / 2, pitch: 0 });
    expect(gazeAt([0, 2, 0], [0, 0, 2]).pitch).toBeCloseTo(-Math.PI / 4);
  });

  it("looks along its gaze, the picture upright", () => {
    const view = mastView({ yaw: Math.PI / 2, pitch: -0.3 });
    expect(view.position.toArray()).toEqual([...MAST_EYE]);
    const look = forward(view);
    expect(look.x).toBeCloseTo(Math.cos(0.3));
    expect(look.y).toBeCloseTo(-Math.sin(0.3));
    expect(up(view).z).toBeCloseTo(0);
  });

  it("pans and tilts at a limited rate, the short way round, and never jumps", () => {
    const turned = turnMast({ yaw: 3, pitch: 0 }, { yaw: -3, pitch: -1 }, 0.1);
    expect(turned.yaw).toBeCloseTo(3.05);
    expect(turned.pitch).toBeCloseTo(-0.03);
    const settled = turnMast({ yaw: 0, pitch: 0 }, { yaw: 0.01, pitch: 0.01 }, 1);
    expect(settled.yaw).toBeCloseTo(0.01);
    expect(settled.pitch).toBeCloseTo(0.01);
  });

  it("sweeps the camp slowly when nothing happens, looking away from the mast", () => {
    const [x, y, z] = mastSweep(0);
    expect(Math.hypot(x, z)).toBeCloseTo(13);
    expect(y).toBe(1);
    for (let seconds = 0; seconds < 200; seconds += 5) {
      const [px, , pz] = mastSweep(seconds);
      expect(Math.hypot(px - MAST_SPOT[0], pz - MAST_SPOT[1])).toBeGreaterThan(14);
    }
    expect(mastSweep(0)).not.toEqual(mastSweep(20));
  });

  it("follows a machine that left or came back, wherever it is, or looks at a spot of the camp", () => {
    const pose: Drawn = { x: 4, y: 0, z: 9, heading: 0, roll: 0, pitch: 0, speed: 0 };
    expect(mastTarget({ machine: "mule" }, () => pose, 0)).toEqual([4, 0.5, 9]);
    expect(mastTarget({ spot: [-10, -7], name: "PANNEAUX SOLAIRES" }, () => pose, 0)).toEqual([-10, 1, -7]);
    expect(mastTarget(null, () => pose, 7)).toEqual(mastSweep(7));
  });
});

describe("the camera of a drone", () => {
  const level: Drawn = { x: 10, y: 20, z: 0, heading: 0, roll: 0, pitch: 0, speed: 0 };

  it("hangs under the nose of the drone and looks forward and 35° down in flight", () => {
    const view = onboardView(level);
    expect(view.position.distanceTo(new Vector3(10, 20, 0))).toBeLessThan(0.5);
    expect(view.position.z).toBeGreaterThan(0);
    const look = forward(view);
    expect(look.z).toBeCloseTo(Math.cos((35 * Math.PI) / 180));
    expect(look.y).toBeCloseTo(-Math.sin((35 * Math.PI) / 180));
  });

  it("turns with the heading of the drone", () => {
    const look = forward(onboardView({ ...level, heading: Math.PI / 2 }));
    expect(look.x).toBeGreaterThan(0.8);
    expect(look.z).toBeCloseTo(0);
  });

  it("keeps the horizon level, whatever the body does", () => {
    for (const heading of [0, 1, -2.5]) {
      const leaning: Drawn = { ...level, heading, roll: 0.3, pitch: 0.2 };
      const view = onboardView(leaning);
      const right = new Vector3(1, 0, 0).applyQuaternion(view.quaternion);
      expect(right.y).toBeCloseTo(0);
      expect(up(view).y).toBeGreaterThan(0.5);
    }
  });

  it("tilts down as its gimbal is set, from straight ahead to straight down", () => {
    expect(forward(onboardView(level, 0)).y).toBeCloseTo(0);
    expect(forward(onboardView(level, Math.PI / 2)).y).toBeCloseTo(-1);
  });

  it("looks nearly level across the pad while the drone is on it, down once it has taken off", () => {
    expect(gimbalTilt(0)).toBeCloseTo(0.05);
    expect(gimbalTilt(-1)).toBeCloseTo(0.05);
    expect(gimbalTilt(1.5)).toBeGreaterThan(0.05);
    expect(gimbalTilt(10)).toBeCloseTo((35 * Math.PI) / 180);
    expect(gimbalTilt(10, 1.2)).toBeCloseTo(1.2);
    expect(gimbalTilt(1.5, 1.2)).toBeCloseTo(0.625);
  });
});
