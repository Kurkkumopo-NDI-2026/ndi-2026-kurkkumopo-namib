import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { advanceObjectives, atWork, WORK } from "./mission";
import { type MachineId, type MissionState, startMission } from "./state";
import { DUNE_CELLS } from "./survey";

function onDay(day: number, state: MissionState = startMission(1)): MissionState {
  return { ...state, day };
}

function send(state: MissionState, machine: MachineId, deployed: boolean): MissionState {
  return applyCommand(state, { type: "deploy", machine, deployed });
}

function work(state: MissionState, minutes: number): MissionState {
  return advanceObjectives(state, minutes, state);
}

function mapped(state: MissionState, cells: readonly number[]): MissionState {
  return { ...state, survey: { ...state.survey, mapped: cells } };
}

function objective(state: MissionState, id: string) {
  return state.objectives.find((candidate) => candidate.id === id);
}

describe("advanceObjectives", () => {
  it("maps the dune as far as the drone flew over it, and ticks it off once all of it is", () => {
    const half = DUNE_CELLS.slice(0, DUNE_CELLS.length / 2).map((_, index) => index);
    const halfway = mapped(onDay(1), half);
    expect(objective(work(halfway, 60), "survey")).toMatchObject({ progress: 0.5, done: false });
    const all = mapped(onDay(1), DUNE_CELLS.map((_, index) => index));
    expect(objective(work(all, 1), "survey")).toMatchObject({ progress: 1, done: true });
  });

  it("does not map the dune as time goes by with a drone out but flown nowhere", () => {
    expect(objective(work(onDay(1), 120), "survey")?.progress).toBe(0);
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

  it("sends the report twice as fast once the summit relays the radio, and nothing else", () => {
    const found = [{ site: "summit" as const, day: 1, minute: 400 }];
    const relayed = (day: number): MissionState => ({
      ...send(onDay(day), "mule", true),
      exploration: { ...startMission(1).exploration, found },
    });
    expect(objective(work(relayed(4), 30), "report")?.done).toBe(true);
    expect(objective(work(relayed(2), 45), "panels")?.progress).toBe(0.5);
  });

  it("works slower after a sortie left with a faulty item, and waits while it is fixed", () => {
    const kit = { ...startMission(1).kit, day: 3, faulty: "radio" as const, leavesAt: 6 * 60 + 30 };
    const left = { ...send(onDay(3), "mule", true), minute: 6 * 60, kit };
    expect(objective(work(left, 60), "samples")?.progress).toBe(0.25);
    const fixing = { ...left, kit: { ...kit, fixed: true } };
    expect(objective(work(fixing, 20), "samples")?.progress).toBe(0);
  });

  it("only works on the objectives of the day", () => {
    const later = work(mapped(send(onDay(2), "mule", true), [0, 1]), 120);
    expect(objective(later, "survey")?.progress).toBe(0);
    expect(objective(later, "samples")?.progress).toBe(0);
  });

  it("keeps a done objective as it is", () => {
    const done = work(send(onDay(2), "mule", true), 90);
    expect(objective(work(done, 60), "panels")).toBe(objective(done, "panels"));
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
  it("names who works for each objective of the raid but the survey, which is flown", () => {
    expect(startMission(1).objectives.map(({ id }) => WORK[id]?.workers)).toEqual([
      undefined,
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
