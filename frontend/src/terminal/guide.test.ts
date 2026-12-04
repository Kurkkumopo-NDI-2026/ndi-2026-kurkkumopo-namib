import { describe, expect, it } from "vitest";
import { type MachineId, type MachineStatus, type MissionState, startMission } from "../game/state";
import { Game } from "./game";
import { guideOf } from "./guide";

const mission = startMission(1);

function withMachine(state: MissionState, id: MachineId, status: MachineStatus, deployed: boolean): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], status, deployed } } };
}

function surveyDone(state: MissionState): MissionState {
  return { ...state, objectives: state.objectives.map((goal) => (goal.day === state.day ? { ...goal, done: true } : goal)) };
}

describe("guideOf", () => {
  it("sends to the alerts while a crisis is open", () => {
    const game = new Game();
    game.skip();
    for (let seconds = 1; seconds < 900 && game.mission.crises.length === 0; seconds += 1) {
      game.run(seconds);
    }
    expect(guideOf(game.mission)).toMatchObject({ kind: "crisis", text: expect.stringMatching(/^DECIDE : /) });
  });

  it("pulls the economy lever when the batteries run low", () => {
    const low = { ...mission, resources: { ...mission.resources, energy: 0.05 }, minute: 22 * 60 - 60 };
    const guide = guideOf({ ...low, camp: { ...low.camp, generatorOn: false } });
    expect(guide).toMatchObject({ kind: "control", control: "eco" });
  });

  it("recalls a machine broken out in the dunes", () => {
    expect(guideOf(withMachine(mission, "scout", "down", true))).toMatchObject({ kind: "control", control: "eclaireur" });
  });

  it("repairs a machine broken at the camp", () => {
    expect(guideOf(withMachine(mission, "mule", "down", false))).toMatchObject({ kind: "control", control: "reparer" });
  });

  it("launches a drone for the photos of the canyon", () => {
    const grounded = withMachine(withMachine(mission, "drone1", "ok", false), "drone2", "ok", false);
    expect(guideOf(grounded)).toMatchObject({ kind: "control", control: "drone1" });
  });

  it("launches the drone that still works when the other is broken", () => {
    const one = withMachine(withMachine(mission, "drone1", "down", false), "drone2", "ok", false);
    expect(guideOf({ ...one, machines: { ...one.machines, drone1: { ...one.machines.drone1, status: "down" } } })).toMatchObject({
      kind: "control",
    });
  });

  it("sends to the drone for the photos once one flies", () => {
    const game = new Game();
    game.skip();
    game.view("Screen_Drone");
    game.run(5);
    expect(guideOf(game.mission)).toMatchObject({ kind: "drone" });
  });

  it("brings the antenna back for the analysis of the photos", () => {
    const shot = { ...mission, survey: { ...mission.survey, shots: [0, 1, 2] } };
    const silent = { ...shot, devices: { ...shot.devices, antenna: { ...shot.devices.antenna, standby: true } } };
    expect(guideOf({ ...silent, modes: { ...silent.modes, economy: true } })).toMatchObject({ kind: "control", control: "eco" });
    expect(guideOf({ ...silent, modes: { ...silent.modes, economy: false } })).toMatchObject({ kind: "control", control: "groupe" });
    expect(guideOf(shot)).toMatchObject({ kind: "wait" });
  });

  it("sends to the map once the QG has drawn the canyon", () => {
    expect(guideOf({ ...mission, survey: { ...mission.survey, shots: [0, 1, 2], analysis: 1 } })).toMatchObject({ kind: "map" });
  });

  it("brings the antenna back for the report of the last day", () => {
    const report = { ...mission, day: 4 };
    const silent = { ...report, devices: { ...report.devices, antenna: { ...report.devices.antenna, standby: true } } };
    expect(guideOf({ ...silent, modes: { ...silent.modes, economy: true } })).toMatchObject({ kind: "control", control: "eco" });
  });

  it("sends the mule out when the day's work needs it", () => {
    expect(guideOf(withMachine({ ...mission, day: 2 }, "mule", "ok", false))).toMatchObject({ kind: "control", control: "mule" });
  });

  it("lets the work go on when it is under way", () => {
    expect(guideOf(withMachine({ ...mission, day: 2 }, "mule", "ok", true))).toMatchObject({ kind: "wait" });
  });

  it("waits once the day's objective is met", () => {
    expect(guideOf(surveyDone(mission))).toMatchObject({ kind: "wait", text: "RIEN DE PLUS AUJOURD'HUI." });
  });

  it("shows the cockpit when Stéphane needs looking after", () => {
    const thirsty = surveyDone({ ...mission, resources: { ...mission.resources, water: 0.5 } });
    expect(guideOf(thirsty)).toMatchObject({ kind: "look", route: "cockpit", text: "ECONOMISE L'EAU." });
  });

  it("explains its advice in MIRA's words", () => {
    expect(guideOf(mission).why).toMatch(/^OBJECTIF FAIT A \d+ %/);
  });
});
