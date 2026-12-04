import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { type Camp, startMission } from "../game/state";
import { campShot, chaseShot, flyDrone, newsOf, spotShot } from "./drone";
import { heightAt } from "./terrain";

describe("campShot", () => {
  it("stays high above the camp, at a constant distance", () => {
    for (const seconds of [0, 12, 77, 300]) {
      const { x, y, z } = campShot(seconds).eye;
      expect(Math.hypot(x, z)).toBeCloseTo(36);
      expect(y).toBeGreaterThan(29);
      expect(y).toBeLessThan(31);
    }
  });

  it("circles around the camp over time, looking at it", () => {
    expect(campShot(0).eye.distanceTo(campShot(20).eye)).toBeGreaterThan(15);
    expect(campShot(40).target.distanceTo(new Vector3(0, 1, 0))).toBeLessThan(2);
  });
});

describe("chaseShot", () => {
  it("looks at a machine from behind and above, turning with it", () => {
    const facingNorth = chaseShot({ x: 0, y: 0, z: 0, heading: 0 });
    expect(facingNorth.eye.toArray()).toEqual([0, 6, -9]);
    expect(facingNorth.target.toArray()).toEqual([0, 1, 2]);
    const facingEast = chaseShot({ x: 0, y: 0, z: 0, heading: Math.PI / 2 });
    expect(facingEast.eye.x).toBeCloseTo(-9);
    expect(facingEast.eye.z).toBeCloseTo(0);
  });

  it("keeps clear of the dunes behind the machine", () => {
    const { eye } = chaseShot({ x: 60, y: 0, z: 40, heading: 0 });
    expect(eye.y).toBeGreaterThanOrEqual(heightAt(eye.x, eye.z) + 2);
  });
});

describe("flyDrone", () => {
  const from = { eye: new Vector3(0, 30, 0), target: new Vector3(0, 0, 0) };
  const to = { eye: new Vector3(10, 30, 0), target: new Vector3(10, 0, 0) };

  it("moves the camera smoothly towards the shot, and points it there", () => {
    const camera = new PerspectiveCamera();
    const shot = flyDrone(camera, from, to, 0.5);
    expect(shot.eye.x).toBeCloseTo(10 * (1 - Math.exp(-1)));
    expect(camera.position.toArray()).toEqual(shot.eye.toArray());
    const forward = camera.getWorldDirection(new Vector3());
    expect(forward.dot(new Vector3(0, -1, 0))).toBeCloseTo(1);
  });

  it("stays put when no time went by, and settles on the shot in a few seconds", () => {
    const camera = new PerspectiveCamera();
    expect(flyDrone(camera, from, to, 0).eye.x).toBe(0);
    expect(flyDrone(camera, from, to, 5).eye.x).toBeCloseTo(10, 0);
  });
});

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
    expect(newsOf(before, camp({ panelsFolded: true }))).toEqual({ spot: [-10, -7] });
    expect(newsOf(before, camp({ panelsSanded: true }))).toEqual({ spot: [-10, -7] });
    expect(newsOf(before, camp({ turbinesBraked: true }))).toEqual({ spot: [-16.5, 2] });
    expect(newsOf(before, camp({ turbinesBroken: true }))).toEqual({ spot: [-16.5, 2] });
  });
});

describe("spotShot", () => {
  it("looks down at a spot of the camp from close by, a little aside", () => {
    const { eye, target } = spotShot([-10, -7]);
    expect(target.toArray()).toEqual([-10, 1, -7]);
    expect(eye.toArray()).toEqual([-3, 11, 4]);
  });
});
