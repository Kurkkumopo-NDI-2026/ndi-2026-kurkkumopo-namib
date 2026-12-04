import { describe, expect, it } from "vitest";
import { type MachineId, type MissionState, startMission } from "../game/state";
import type { Pose } from "../scene/routes";
import { type Bearing, linkUp, machineBearings, trackFixes } from "./mapFixes";

const mission = startMission(7);

function withAntenna(state: MissionState, standby: boolean): MissionState {
  return { ...state, devices: { ...state.devices, antenna: { ...state.devices.antenna, standby } } };
}

const flying: MissionState = {
  ...mission,
  survey: { ...mission.survey, drone: "drone1", x: 40, z: -30, heading: Math.PI / 2 },
};

/** Every machine at the same bearing. */
function all(bearing: Bearing): Record<MachineId, Bearing> {
  return { mule: bearing, scout: bearing, drone1: bearing, drone2: bearing };
}

const posed = (id: MachineId): Pose => ({ x: id.length, y: 3, z: -id.length, heading: 0.5 });

describe("linkUp", () => {
  it("holds while the antenna runs and no storm blows", () => {
    expect(linkUp(mission)).toBe(true);
  });

  it("drops with the antenna on standby, whoever put it there", () => {
    expect(linkUp(withAntenna(mission, true))).toBe(false);
    expect(linkUp({ ...withAntenna(mission, true), shed: ["antenna"] })).toBe(false);
  });

  it("drops while a storm blows", () => {
    expect(linkUp({ ...mission, storm: { day: 1, until: 600 } })).toBe(false);
  });
});

describe("machineBearings", () => {
  it("takes the survey drone from the survey and the others from the outdoor scene", () => {
    const bearings = machineBearings(flying, posed);
    expect(bearings.mule).toEqual(posed("mule"));
    expect(bearings.drone2).toEqual(posed("drone2"));
    expect(bearings.drone1.x).toBe(40);
    expect(bearings.drone1.z).toBe(-30);
    // Flying towards +Z in the survey is heading 0 for the models.
    expect(bearings.drone1.heading).toBeCloseTo(0);
  });

  it("turns the survey heading into the heading of the models", () => {
    const east = machineBearings({ ...flying, survey: { ...flying.survey, heading: 0 } }, posed);
    expect(east.drone1.heading).toBeCloseTo(Math.PI / 2);
  });

  it("takes every machine from the outdoor scene when no drone surveys", () => {
    const grounded = { ...mission, machines: { ...mission.machines, drone1: { ...mission.machines.drone1, deployed: false } } };
    expect(machineBearings(grounded, posed).drone1).toEqual(posed("drone1"));
  });
});

describe("trackFixes", () => {
  it("takes the first fixes even without a link", () => {
    const fixes = trackFixes(null, withAntenna(mission, true), all({ x: 1, z: 2, heading: 0 }));
    expect(fixes.mule).toEqual({ x: 1, z: 2, heading: 0, day: 1, minute: mission.minute, trail: [[1, 2]] });
  });

  it("follows the machines while the link holds, with the time of the fix", () => {
    const first = trackFixes(null, mission, all({ x: 0, z: 0, heading: 0 }));
    const later = { ...mission, day: 2, minute: 860 };
    const fixes = trackFixes(first, later, all({ x: 5, z: 0, heading: 1 }));
    expect(fixes.scout).toMatchObject({ x: 5, z: 0, heading: 1, day: 2, minute: 860 });
    expect(fixes.scout.trail).toEqual([
      [0, 0],
      [5, 0],
    ]);
  });

  it("keeps a point of the trail every two metres only", () => {
    const first = trackFixes(null, mission, all({ x: 0, z: 0, heading: 0 }));
    const fixes = trackFixes(first, mission, all({ x: 1, z: 1, heading: 0 }));
    expect(fixes.drone2.trail).toEqual([[0, 0]]);
    expect(fixes.drone2.x).toBe(1);
  });

  it("forgets the oldest points of a long trail", () => {
    let fixes = trackFixes(null, mission, all({ x: 0, z: 0, heading: 0 }));
    for (let step = 1; step <= 50; step += 1) {
      fixes = trackFixes(fixes, mission, all({ x: step * 3, z: 0, heading: 0 }));
    }
    expect(fixes.mule.trail).toHaveLength(40);
    expect(fixes.mule.trail.at(-1)).toEqual([150, 0]);
  });

  it("keeps the last fixes while the link is down, and jumps to the truth when it comes back", () => {
    const first = trackFixes(null, mission, all({ x: 0, z: 0, heading: 0 }));
    const lost = withAntenna({ ...mission, minute: 900 }, true);
    expect(trackFixes(first, lost, all({ x: 30, z: 0, heading: 0 }))).toBe(first);
    const back = trackFixes(first, { ...mission, minute: 960 }, all({ x: 30, z: 0, heading: 0 }));
    expect(back.mule).toMatchObject({ x: 30, minute: 960 });
  });
});
