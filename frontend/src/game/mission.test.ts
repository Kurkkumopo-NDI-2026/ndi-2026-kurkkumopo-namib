import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { advanceObjectives } from "./mission";
import { type MachineId, type MissionState, startMission } from "./state";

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
