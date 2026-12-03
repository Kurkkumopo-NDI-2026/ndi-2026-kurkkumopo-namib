import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { advanceObjectives, atWork, score, WIN_BONUS, WORK } from "./mission";
import { type MachineId, type MissionState, startMission } from "./state";
import { HEAT_STROKE } from "./survival";

function onDay(day: number, state: MissionState = startMission(1)): MissionState {
  return { ...state, day };
}

function send(state: MissionState, machine: MachineId, deployed: boolean): MissionState {
  return applyCommand(state, { type: "deploy", machine, deployed });
}

function work(state: MissionState, minutes: number): MissionState {
  return advanceObjectives(state, minutes, state);
}

function objective(state: MissionState, id: string) {
  return state.objectives.find((candidate) => candidate.id === id);
}

describe("advanceObjectives", () => {
  it("maps the dune with a drone out, and ticks it off after two hours", () => {
    const day1 = onDay(1);
    expect(objective(work(day1, 60), "survey")).toMatchObject({ progress: 0.5, done: false });
    expect(objective(work(work(day1, 60), 60), "survey")).toMatchObject({ progress: 1, done: true });
  });

  it("maps the dune with either drone", () => {
    const second = send(send(onDay(1), "drone1", false), "drone2", true);
    expect(objective(work(second, 60), "survey")?.progress).toBe(0.5);
  });

  it("does not map the dune with every drone docked or broken down", () => {
    const docked = send(onDay(1), "drone1", false);
    expect(objective(work(docked, 60), "survey")?.progress).toBe(0);
    const { machines } = onDay(1);
    const broken = { ...onDay(1), machines: { ...machines, drone1: { ...machines.drone1, status: "down" as const } } };
    expect(objective(work(broken, 60), "survey")?.progress).toBe(0);
  });

  it("cleans the panels and brings the samples back with the mule out", () => {
    expect(objective(work(onDay(2), 90), "panels")?.done).toBe(false);
    expect(objective(work(send(onDay(2), "mule", true), 90), "panels")?.done).toBe(true);
    expect(objective(work(send(onDay(3), "mule", true), 90), "samples")).toMatchObject({ progress: 0.5, done: false });
  });

  it("sends the report while the antenna runs on the energy of the camp", () => {
    expect(objective(work(onDay(4), 60), "report")?.done).toBe(true);
    const off = applyCommand(onDay(4), { type: "standby", device: "antenna", standby: true });
    expect(objective(work(off, 60), "report")?.progress).toBe(0);
    const flat = { ...onDay(4), resources: { ...onDay(4).resources, energy: 0 } };
    expect(objective(work(flat, 60), "report")?.progress).toBe(0);
  });

  it("works slower after a sortie left with a faulty item, and waits while it is fixed", () => {
    const kit = { ...startMission(1).kit, day: 1, faulty: "radio" as const, leavesAt: 6 * 60 + 30 };
    const left = { ...onDay(1), minute: 6 * 60, kit };
    expect(objective(work(left, 60), "survey")?.progress).toBe(0.375);
    const fixing = { ...left, kit: { ...kit, fixed: true } };
    expect(objective(work(fixing, 20), "survey")?.progress).toBe(0);
  });

  it("only works on the objectives of the day", () => {
    const later = work(onDay(2), 120);
    expect(objective(later, "survey")?.progress).toBe(0);
  });

  it("keeps a done objective as it is", () => {
    const done = work(onDay(1), 120);
    expect(objective(work(done, 60), "survey")).toBe(objective(done, "survey"));
  });

  it("ignores an objective it does not know", () => {
    const unknown = { id: "fogNets", label: "Déployer les filets", day: 1, done: false, progress: 0 };
    const state = { ...onDay(1), objectives: [unknown] };
    expect(work(state, 60).objectives[0]).toBe(unknown);
  });

  it("does no work over the night", () => {
    const dusk = onDay(1);
    const dawn = onDay(2, dusk);
    expect(advanceObjectives(dawn, 60, dusk)).toBe(dawn);
  });
});

describe("atWork", () => {
  it("names who works for each objective of the raid", () => {
    expect(startMission(1).objectives.map(({ id }) => WORK[id]?.workers)).toEqual([
      ["drone1", "drone2"],
      ["mule"],
      ["mule"],
      ["antenna"],
    ]);
  });

  it("sees a machine at work while it is out and running, and the antenna while it sends", () => {
    expect(atWork(onDay(1), "drone1")).toBe(true);
    expect(atWork(onDay(1), "mule")).toBe(false);
    expect(atWork(onDay(1), "antenna")).toBe(true);
    const off = applyCommand(onDay(1), { type: "standby", device: "antenna", standby: true });
    expect(atWork(off, "antenna")).toBe(false);
  });
});

describe("score", () => {
  const allDone = startMission(1).objectives.map((item) => ({ ...item, done: true, progress: 1 }));
  const empty = { energy: 0, water: 0, fuel: 0, parts: 0 };

  it("counts the stores at the start and a fit explorer, with no objective done yet", () => {
    // Energy: 8 of 12 kWh; water, fuel and parts all there; hydration 100, body at 37 °C.
    expect(score(startMission(1))).toBe(Math.round(((8 / 12 + 3) / 4) * 250 + 250));
  });

  it("weighs the objectives done most", () => {
    const half = startMission(1).objectives.map((item, index) => ({ ...item, done: index < 2 }));
    expect(score({ ...startMission(1), objectives: half }) - score(startMission(1))).toBe(250);
  });

  it("counts what is left of the stores, capped at what the camp started with", () => {
    const spent = { ...startMission(1), resources: { ...startMission(1).resources, water: 6, fuel: 0 } };
    expect(score(startMission(1)) - score(spent)).toBe(Math.round((0.5 / 4 + 1 / 4) * 250));
    const rich = { ...startMission(1), resources: { energy: 99, water: 99, fuel: 99, parts: 99 } };
    expect(score(rich)).toBe(500);
  });

  it("counts Stéphane's condition", () => {
    const weak = { ...startMission(1), explorer: { hydration: 50, temperature: 38.5 } };
    expect(score(startMission(1)) - score(weak)).toBe(125);
  });

  it("adds a bonus to a won mission", () => {
    expect(score({ ...startMission(1), outcome: "won" })).toBe(score(startMission(1)) + WIN_BONUS);
  });

  it("scores a lost mission below a won one in every case", () => {
    const bestHeatLoss: MissionState = {
      ...startMission(1),
      outcome: "lost",
      objectives: allDone,
      resources: { energy: 12, water: 12, fuel: 10, parts: 3 },
      explorer: { hydration: 100, temperature: HEAT_STROKE },
    };
    const bestThirstLoss: MissionState = { ...bestHeatLoss, resources: { ...bestHeatLoss.resources, water: 0 } };
    const worstWin: MissionState = {
      ...startMission(1),
      outcome: "won",
      resources: empty,
      explorer: { hydration: 0, temperature: HEAT_STROKE },
    };
    expect(score(worstWin)).toBe(WIN_BONUS);
    expect(score(bestHeatLoss)).toBeLessThan(score(worstWin));
    expect(score(bestThirstLoss)).toBeLessThan(score(worstWin));
  });
});
