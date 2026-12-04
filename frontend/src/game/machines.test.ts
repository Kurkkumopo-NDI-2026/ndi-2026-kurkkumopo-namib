import { describe, expect, it } from "vitest";
import {
  DRONE_RETURN_BATTERY,
  NIGHT_DRAIN,
  OVERHEAT_DEGRADED,
  OVERHEAT_DOWN,
  updateMachines,
} from "./machines";
import { type Machine, type MachineId, MISSION_MINUTES_PER_SECOND, type MissionState, startMission } from "./state";

/** The first morning, cool, with some machines changed. */
function withMachines(changes: Partial<Record<MachineId, Partial<Machine>>>, base = startMission(1)): MissionState {
  const machines = { ...base.machines };
  for (const [id, change] of Object.entries(changes) as [MachineId, Partial<Machine>][]) {
    machines[id] = { ...machines[id], ...change };
  }
  return { ...base, machines };
}

function run(state: MissionState, minutes: number): MissionState {
  return updateMachines(state, minutes, state);
}

describe("batteries of the machines", () => {
  it("drains a flying drone faster than a robot at work", () => {
    const state = withMachines({ drone1: { deployed: true }, scout: { deployed: true } });
    const after = run(state, 60).machines;
    expect(after.drone1.battery).toBeCloseTo(88);
    expect(after.scout.battery).toBeCloseTo(100 - 60 / 7);
  });

  it("drains a degraded machine faster", () => {
    const state = withMachines({ scout: { deployed: true, status: "degraded" } });
    expect(run(state, 70).machines.scout.battery).toBeCloseTo(85);
  });

  it("keeps a drone in the air about four and a half real minutes before it flies home", () => {
    const state = withMachines({ drone1: { deployed: true } });
    expect(run(state, 250 * MISSION_MINUTES_PER_SECOND).machines.drone1.deployed).toBe(true);
    const back = run(state, 270 * MISSION_MINUTES_PER_SECOND).machines.drone1;
    expect(back).toMatchObject({ deployed: false, status: "ok" });
    expect(back.battery).toBeLessThan(DRONE_RETURN_BATTERY);
  });

  it("stops a machine where it stands when its battery runs out", () => {
    const state = withMachines({ mule: { deployed: true, battery: 5 }, drone2: { deployed: true, battery: 21 } });
    const after = run(state, 120).machines;
    expect(after.mule).toMatchObject({ battery: 0, status: "down", deployed: true });
    expect(after.drone2).toMatchObject({ battery: 0, status: "down", deployed: true });
  });

  it("leaves a machine that is down where it stands", () => {
    const state = withMachines({ scout: { deployed: true, battery: 40, status: "down" } });
    expect(run(state, 60).machines.scout).toEqual(state.machines.scout);
  });

  it("recharges docked machines on their running chargers", () => {
    const state = withMachines({ drone2: { battery: 10 }, mule: { battery: 10 } });
    const after = run(state, 40).machines;
    expect(after.drone2.battery).toBeCloseTo(50);
    expect(after.mule.battery).toBeCloseTo(30);
    expect(run(state, 600).machines.drone2.battery).toBe(100);
  });

  it("does not recharge on a charger on standby", () => {
    const base = startMission(1);
    const devices = { ...base.devices, droneCharger: { ...base.devices.droneCharger, standby: true } };
    const state = withMachines({ drone2: { battery: 10 }, mule: { battery: 10 } }, { ...base, devices });
    const after = run(state, 40).machines;
    expect(after.drone2.battery).toBe(10);
    expect(after.mule.battery).toBeCloseTo(30);
  });

  it("does not recharge once the camp is out of energy", () => {
    const base = startMission(1);
    const state = withMachines({ drone2: { battery: 10 } }, { ...base, resources: { ...base.resources, energy: 0 } });
    expect(run(state, 40).machines.drone2.battery).toBe(10);
  });
});

describe("heat on the machines", () => {
  const noon: MissionState = { ...startMission(1), minute: 14 * 60 };

  it("degrades a robot left out in the heat, then breaks it down", () => {
    const state = withMachines({ mule: { deployed: true } }, noon);
    expect(run(state, OVERHEAT_DEGRADED - 1).machines.mule.status).toBe("ok");
    expect(run(state, OVERHEAT_DEGRADED).machines.mule).toMatchObject({ status: "degraded", overheat: 60 });
    expect(run(state, 400).machines.mule).toMatchObject({ status: "down", overheat: OVERHEAT_DOWN });
  });

  it("keeps the damage already done to a robot", () => {
    const state = withMachines({ scout: { deployed: true, status: "degraded", overheat: 10 } }, noon);
    expect(run(state, 5).machines.scout).toMatchObject({ status: "degraded", overheat: 15 });
  });

  it("cools down a docked robot and one out in the cool of the morning", () => {
    const docked = withMachines({ mule: { overheat: 100 } }, noon);
    expect(run(docked, 30).machines.mule.overheat).toBe(40);
    expect(run(docked, 80).machines.mule.overheat).toBe(0);
    const morning = withMachines({ scout: { deployed: true, overheat: 100 } });
    expect(run(morning, 10).machines.scout.overheat).toBe(80);
  });

  it("lets the drones fly in the heat", () => {
    const state = withMachines({ drone1: { deployed: true } }, noon);
    expect(run(state, 200).machines.drone1).toMatchObject({ status: "ok", overheat: 0 });
  });
});

describe("night on the machines", () => {
  const evening: MissionState = { ...startMission(1), minute: 19 * 60 };

  function night(state: MissionState): MissionState {
    return updateMachines({ ...state, day: state.day + 1, minute: 5 * 60 }, 60, state);
  }

  it("fills up the docked machines on a running charger and cools every machine down", () => {
    const state = withMachines({ drone2: { battery: 5 }, mule: { battery: 30, overheat: 120 } }, evening);
    const after = night(state).machines;
    expect(after.drone2.battery).toBe(100);
    expect(after.mule).toMatchObject({ battery: 100, overheat: 0 });
  });

  it("leaves a docked machine empty when its charger was on standby", () => {
    const devices = { ...evening.devices, robotCharger: { ...evening.devices.robotCharger, standby: true } };
    const state = withMachines({ mule: { battery: 30 } }, { ...evening, devices });
    expect(night(state).machines.mule.battery).toBe(30);
  });

  it("costs a night of charge to the machines left out", () => {
    const state = withMachines(
      { scout: { battery: 60, overheat: 90, status: "degraded" }, drone1: { battery: 20 } },
      evening,
    );
    const after = night(state).machines;
    expect(after.scout).toMatchObject({ battery: 60 - NIGHT_DRAIN, overheat: 0, status: "degraded", deployed: true });
    expect(after.drone1).toMatchObject({ battery: 0, status: "down", deployed: true });
  });
});
