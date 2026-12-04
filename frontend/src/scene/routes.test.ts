import { describe, expect, it } from "vitest";
import { expeditionPose, launchExpedition, MULE_SPEED } from "../game/expedition";
import {
  type MachineId,
  type MachineStatus,
  MISSION_MINUTES_PER_SECOND,
  type MissionState,
  startMission,
} from "../game/state";
import { DOCKS, type Motion, muleLeg, muleTrip, stepMotion, TRIPS, workPose } from "./routes";
import { heightAt } from "./terrain";

const start = startMission(1);

function withMachine(id: MachineId, deployed: boolean, status: MachineStatus = "ok", base = start): MissionState {
  return { ...base, machines: { ...base.machines, [id]: { ...base.machines[id], deployed, status } } };
}

function onDay(day: number, minute: number, done = false, progress = 0): MissionState {
  return { ...start, day, minute, objectives: start.objectives.map((objective) => ({ ...objective, done, progress })) };
}

function docked(id: MachineId): Motion {
  return { ...DOCKS[id], travelled: 0 };
}

/** Runs a machine for some real seconds, by steps of a tenth of a second. */
function run(from: Motion, id: MachineId, mission: MissionState, seconds: number): Motion {
  let motion = from;
  for (let step = 0; step < seconds * 10; step += 1) {
    motion = stepMotion(motion, id, mission, 0.1);
  }
  return motion;
}

function flatGap(a: Motion, b: { x: number; z: number }): number {
  return Math.hypot(a.x - b.x, a.z - b.z);
}

describe("docks", () => {
  it("stands the robots on the sand and the drones on their pads", () => {
    expect(DOCKS.mule.y).toBe(heightAt(DOCKS.mule.x, DOCKS.mule.z));
    expect(DOCKS.scout.y).toBe(heightAt(DOCKS.scout.x, DOCKS.scout.z));
    expect(DOCKS.drone1.y).toBeGreaterThan(0);
    expect(DOCKS.drone1.x).not.toBe(DOCKS.drone2.x);
  });
});

describe("muleTrip", () => {
  it("drives to the site of the objective of the day while it is not done", () => {
    expect(muleTrip(onDay(2, 600))).toBe("panels");
    expect(muleTrip(onDay(3, 600))).toBe("samples");
  });

  it("makes a round of the dunes on the other days, or once the work is done", () => {
    expect(muleTrip(onDay(1, 600))).toBe("round");
    expect(muleTrip(onDay(2, 600, true))).toBe("round");
  });
});

describe("workPose", () => {
  it("sends the mule out of the camp gate to its site and back, as the work of its objective goes", () => {
    const leaving = workPose("mule", onDay(2, 600));
    expect([leaving.x, leaving.z]).toEqual([...TRIPS.panels.out[0]]);
    expect(muleLeg(onDay(2, 600))).toBe("out");
    expect(muleLeg(onDay(2, 600, false, 0.5))).toBe("work");
    expect(muleLeg(onDay(2, 600, false, 0.8))).toBe("back");
    const site = workPose("mule", onDay(2, 600, false, 0.5));
    expect(Math.hypot(site.x + 10, site.z + 7)).toBeLessThan(6);
    const back = workPose("mule", onDay(2, 600, false, 0.999));
    expect(Math.hypot(back.x - TRIPS.panels.out[0][0], back.z - TRIPS.panels.out[0][1])).toBeLessThan(1);
  });

  it("drives the mule on a round of the dunes by the mission clock", () => {
    expect(muleLeg(onDay(1, 0))).toBe("out");
    expect(muleLeg(onDay(1, 40))).toBe("work");
    expect(workPose("mule", onDay(1, 40))).not.toEqual(workPose("mule", onDay(1, 41)));
  });

  it("keeps the mule on the sand, facing the way it drives", () => {
    const pose = workPose("mule", onDay(1, 10));
    const ahead = workPose("mule", onDay(1, 11));
    expect(pose.y).toBe(heightAt(pose.x, pose.z));
    expect(Math.atan2(ahead.x - pose.x, ahead.z - pose.z)).toBeCloseTo(pose.heading);
  });

  it("drives the scout round the camp, facing along its circle", () => {
    const pose = workPose("scout", onDay(1, 400));
    const ahead = workPose("scout", onDay(1, 401));
    expect(Math.hypot(pose.x, pose.z)).toBeCloseTo(27);
    expect(pose.y).toBe(heightAt(pose.x, pose.z));
    expect(Math.atan2(ahead.x - pose.x, ahead.z - pose.z)).toBeCloseTo(pose.heading, 1);
  });

  it("flies the drones high over the dunes, half a sweep apart", () => {
    const one = workPose("drone1", onDay(1, 400));
    const two = workPose("drone2", onDay(1, 400));
    expect(one.y).toBe(20);
    expect(one.x).toBeLessThan(-10);
    expect(Math.hypot(one.x - two.x, one.z - two.z)).toBeGreaterThan(10);
  });
});

describe("stepMotion", () => {
  it("leaves a docked machine where it is", () => {
    expect(stepMotion(docked("mule"), "mule", start, 0.1)).toEqual(docked("mule"));
    expect(stepMotion(docked("drone2"), "drone2", start, 0.1)).toEqual(docked("drone2"));
  });

  it("drives a machine out at its own speed, never jumping", () => {
    const out = withMachine("mule", true);
    const moved = stepMotion(docked("mule"), "mule", out, 1);
    expect(flatGap(moved, DOCKS.mule)).toBeCloseTo(3.75);
    expect(moved.travelled).toBeCloseTo(3.75);
    expect(moved.y).toBe(heightAt(moved.x, moved.z));
  });

  it("drives the mule on an expedition where the rules put it, at the speed of the expedition", () => {
    const found = [{ site: "arch" as const, day: 1, minute: 300 }];
    const sent = launchExpedition({ ...start, exploration: { ...start.exploration, found } }, "arch");
    const later = { ...sent, exploration: { ...sent.exploration, expedition: { ...sent.exploration.expedition!, travelled: 40 } } };
    const goal = workPose("mule", later);
    const pose = expeditionPose(later)!;
    expect(goal).toEqual({ x: pose.x, y: heightAt(pose.x, pose.z), z: pose.z, heading: pose.heading });
    const moved = stepMotion(docked("mule"), "mule", later, 1);
    expect(flatGap(moved, DOCKS.mule)).toBeCloseTo(MULE_SPEED * MISSION_MINUTES_PER_SECOND * 1.5);
  });

  it("slows a degraded machine down", () => {
    const moved = stepMotion(docked("mule"), "mule", withMachine("mule", true, "degraded"), 1);
    expect(flatGap(moved, DOCKS.mule)).toBeCloseTo(1.875);
  });

  it("catches up with the route, then follows it", () => {
    const out = withMachine("scout", true);
    const there = run(docked("scout"), "scout", out, 20);
    const goal = workPose("scout", out);
    expect(flatGap(there, goal)).toBeCloseTo(0);
    expect(there.heading).toBeCloseTo(goal.heading);
  });

  it("turns at a limited rate", () => {
    const back = { ...docked("mule"), x: 30, z: 7, heading: 0 };
    const moved = stepMotion(back, "mule", start, 0.1);
    expect(Math.abs(moved.heading)).toBeCloseTo(0.3);
  });

  it("brings a recalled machine back to its dock", () => {
    const away = { ...docked("mule"), x: 20, z: 20 };
    expect(run(away, "mule", start, 20)).toMatchObject({ x: DOCKS.mule.x, z: DOCKS.mule.z });
  });

  it("stops a robot broken down out there, and tows it home slowly once recalled", () => {
    const away = { ...docked("mule"), x: 20, z: 20 };
    expect(stepMotion(away, "mule", withMachine("mule", true, "down"), 1)).toBe(away);
    const towed = stepMotion(away, "mule", withMachine("mule", false, "down"), 1);
    expect(flatGap(towed, away)).toBeCloseTo(1.3125);
  });

  it("drops a drone broken down in flight to the sand", () => {
    const flying = { ...docked("drone1"), x: 40, y: 20, z: 0 };
    const down = withMachine("drone1", true, "down");
    expect(stepMotion(flying, "drone1", down, 1).y).toBe(16);
    expect(run(flying, "drone1", down, 10)).toMatchObject({ x: 40, y: heightAt(40, 0), z: 0 });
  });

  it("climbs a drone to its cruise height on the way out", () => {
    const out = withMachine("drone1", true);
    const climbing = stepMotion(docked("drone1"), "drone1", out, 1);
    expect(climbing.y).toBeGreaterThan(DOCKS.drone1.y);
    expect(run(docked("drone1"), "drone1", out, 30).y).toBe(20);
  });

  it("flies a drone home at its cruise height, then lands it on its pad", () => {
    const away = { ...docked("drone1"), x: -30, y: 20, z: 30 };
    const recalled = withMachine("drone1", false);
    expect(stepMotion(away, "drone1", recalled, 1).y).toBe(20);
    expect(run(away, "drone1", recalled, 30)).toMatchObject({ x: DOCKS.drone1.x, y: DOCKS.drone1.y, z: DOCKS.drone1.z });
  });

  it("keeps its heading while going straight up or down", () => {
    const above = { ...docked("drone1"), y: 10, heading: 1 };
    expect(stepMotion(above, "drone1", withMachine("drone1", false), 0.1).heading).toBeCloseTo(0.7);
  });
});
