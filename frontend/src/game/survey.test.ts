import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { type MachineId, type MissionState, type Stick, startMission } from "./state";
import {
  AUTOPILOT_DELAY,
  CELL_SIZE,
  DRONE_SPEED,
  DUNE_CELLS,
  flySurvey,
  LAUNCH,
  MIRA_PACE,
  mappedShare,
  surveyActivity,
  surveyCells,
  surveyDrone,
  TURN_RATE,
} from "./survey";
import { inZone, PLAY_AREA, ZONES } from "./zones";

const steer = (state: MissionState, turn: Stick, thrust: Stick): MissionState =>
  applyCommand(state, { type: "steer", turn, thrust });

const deploy = (state: MissionState, machine: MachineId, deployed: boolean): MissionState =>
  applyCommand(state, { type: "deploy", machine, deployed });

/** The mission with drone 1 out, flown once so that the survey follows it, then placed and aimed. */
function flyingAt(x: number, z: number, heading: number, changes: Partial<MissionState> = {}): MissionState {
  const state = flySurvey({ ...startMission(1), ...changes }, 0.001);
  return { ...state, survey: { ...state.survey, x, z, heading } };
}

/** The mission some seconds later, one frame at a time, the stick left as it is. */
function wait(state: MissionState, seconds: number): MissionState {
  let current = state;
  for (let frame = 0; frame < seconds * 30; frame += 1) {
    current = flySurvey(current, 1 / 30);
  }
  return current;
}

describe("DUNE_CELLS", () => {
  it("cuts Dune 7 into a few dozen cells, all inside it", () => {
    expect(DUNE_CELLS).toHaveLength(32);
    for (const cell of DUNE_CELLS) {
      expect(inZone(ZONES.dune7, cell.x, cell.z)).toBe(true);
      expect(Math.abs(cell.x - ZONES.dune7.x) % CELL_SIZE).toBe(CELL_SIZE / 2);
    }
  });
});

describe("surveyDrone", () => {
  it("is drone 1 on the helisurface, facing Dune 7, when the raid starts", () => {
    expect(surveyDrone(startMission(1))).toEqual({ machine: "drone1", ...LAUNCH, autopilot: false });
    expect(LAUNCH).toMatchObject({ x: ZONES.helisurface.x, z: ZONES.helisurface.z });
  });

  it("falls back on drone 2, then on none, as drone 1 is docked or broken", () => {
    const both = deploy(startMission(1), "drone2", true);
    const broken = { ...both, machines: { ...both.machines, drone1: { ...both.machines.drone1, status: "down" as const } } };
    expect(surveyDrone(broken)?.machine).toBe("drone2");
    expect(surveyDrone(deploy(both, "drone1", false))?.machine).toBe("drone2");
    expect(surveyDrone(deploy(startMission(1), "drone1", false))).toBeNull();
  });

  it("follows the flight of the drone it belongs to", () => {
    const flown = flyingAt(40, -30, 1);
    expect(surveyDrone(flown)).toEqual({ machine: "drone1", x: 40, z: -30, heading: 1, autopilot: false });
  });
});

describe("steer", () => {
  it("sets the stick, counts as an order and gives the drone back to the explorer", () => {
    const idle = { ...startMission(1), vigilance: { ...startMission(1).vigilance, idleSeconds: 50 } };
    const taken = { ...idle, survey: { ...idle.survey, idle: 30, autopilot: true } };
    const steered = steer(taken, -1, 1);
    expect(steered.survey).toMatchObject({ turn: -1, thrust: 1, idle: 0, autopilot: false });
    expect(steered.vigilance.idleSeconds).toBe(0);
  });
});

describe("flySurvey", () => {
  it("flies forward and back along the heading at the drone speed", () => {
    const start = steer(flyingAt(0, 0, 0), 0, 1);
    expect(flySurvey(start, 2).survey).toMatchObject({ z: 0, heading: 0 });
    expect(flySurvey(start, 2).survey.x).toBeCloseTo(2 * DRONE_SPEED);
    const south = steer(flyingAt(0, 0, Math.PI / 2), 0, -1);
    expect(flySurvey(south, 1).survey.z).toBeCloseTo(-DRONE_SPEED);
  });

  it("turns at the turn rate, right towards +z", () => {
    const turning = steer(flyingAt(0, 0, 0), 1, 0);
    expect(flySurvey(turning, 0.5).survey).toMatchObject({ x: 0, z: 0 });
    expect(flySurvey(turning, 0.5).survey.heading).toBeCloseTo(TURN_RATE / 2);
    expect(flySurvey(steer(turning, -1, 0), 0.5).survey.heading).toBeCloseTo(-TURN_RATE / 2);
  });

  it("keeps the drone inside the play area", () => {
    const edge = steer(flyingAt(PLAY_AREA.maxX - 1, PLAY_AREA.minZ + 1, -Math.PI / 4), 0, 1);
    expect(flySurvey(edge, 10).survey).toMatchObject({ x: PLAY_AREA.maxX, z: PLAY_AREA.minZ });
  });

  it("flies slower when the sortie left with a faulty kit", () => {
    const kit = { day: 1, checked: [], faulty: "radio" as const, level: 30, fixed: false, leavesAt: 360 };
    const slowed = steer(flyingAt(0, 0, 0, { kit }), 0, 1);
    expect(flySurvey(slowed, 1).survey.x).toBeCloseTo(DRONE_SPEED * 0.75);
  });

  it("does nothing while a crisis is open, once the mission is over, or for no time", () => {
    const moving = steer(flyingAt(0, 0, 0), 0, 1);
    const crisis = { id: 1, kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const waiting: MissionState = { ...moving, crises: [crisis] };
    expect(flySurvey(waiting, 1)).toBe(waiting);
    const won: MissionState = { ...moving, outcome: "won" };
    expect(flySurvey(won, 1)).toBe(won);
    expect(flySurvey(moving, 0)).toBe(moving);
  });

  it("forgets a flight once no drone flies, and starts the next one from the helisurface", () => {
    const away = steer(flyingAt(40, -30, 1), 0, 1);
    const docked = flySurvey(deploy(away, "drone1", false), 1);
    expect(docked.survey).toMatchObject({ drone: null, x: 40, z: -30, autopilot: false });
    expect(flySurvey(docked, 1)).toBe(docked);
    const relaunched = flySurvey(deploy(docked, "drone1", true), 1);
    expect(relaunched.survey.drone).toBe("drone1");
    expect(relaunched.survey.x).toBeCloseTo(LAUNCH.x + Math.cos(LAUNCH.heading) * DRONE_SPEED);
  });

  it("forgets the flight of a drone recalled during a crisis, so that a relaunch starts from the helisurface", () => {
    const crisis = { id: 1, kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const away: MissionState = { ...flyingAt(40, -30, 1), crises: [crisis] };
    const docked = flySurvey(deploy(away, "drone1", false), 1);
    expect(docked.survey).toMatchObject({ drone: null, autopilot: false });
    const relaunched = flySurvey(deploy(docked, "drone1", true), 1);
    expect(surveyDrone(relaunched)).toMatchObject({ x: LAUNCH.x, z: LAUNCH.z });
  });

  it("starts drone 2 from the helisurface when it takes over from drone 1", () => {
    const both = deploy(steer(flyingAt(40, -30, 1), 0, 0), "drone2", true);
    const handed = flySurvey(deploy(both, "drone1", false), 0.001);
    expect(handed.survey).toMatchObject({ drone: "drone2", x: LAUNCH.x, z: LAUNCH.z });
  });

  it("maps the cells the drone passes over, once, for good", () => {
    const first = DUNE_CELLS[0];
    const over = flySurvey(steer(flyingAt(first.x - 10, first.z, 0), 0, 1), 10 / DRONE_SPEED);
    expect(over.survey.mapped).toContain(0);
    expect(surveyCells(over)[0]).toEqual({ ...first, mapped: true });
    const again = flySurvey(steer(over, 0, -1), 10 / DRONE_SPEED);
    expect(again.survey.mapped.filter((index) => index === 0)).toHaveLength(1);
    expect(surveyCells(again).filter(({ mapped }) => mapped).length).toBe(again.survey.mapped.length);
    expect(mappedShare(again)).toBe(again.survey.mapped.length / DUNE_CELLS.length);
  });

  it("skips no cell over a long frame", () => {
    const row = DUNE_CELLS.filter(({ z }) => z === DUNE_CELLS[0].z);
    const start = steer(flyingAt(row[0].x - 5, row[0].z, 0), 0, 1);
    const across = flySurvey(start, 40 / DRONE_SPEED);
    expect(row.every((cell) => surveyCells(across).some((seen) => seen.x === cell.x && seen.mapped))).toBe(true);
  });

  it("lets MIRA fly towards the nearest cell left once the stick is neutral long enough", () => {
    const left = steer(flyingAt(LAUNCH.x, LAUNCH.z, Math.PI), 0, 0);
    const waiting = wait(left, AUTOPILOT_DELAY.alert - 1);
    expect(waiting.survey).toMatchObject({ x: LAUNCH.x, autopilot: false });
    const taken = wait(waiting, 2);
    expect(taken.survey.autopilot).toBe(true);
    const later = flySurvey(taken, 1);
    const flown = Math.hypot(later.survey.x - taken.survey.x, later.survey.z - taken.survey.z);
    // Half the speed of the explorer, a little less in a straight line as she turns towards the cell.
    expect(flown).toBeLessThanOrEqual(DRONE_SPEED * MIRA_PACE);
    expect(flown).toBeGreaterThan(DRONE_SPEED * MIRA_PACE * 0.9);
    expect(steer(later, 0, 0).survey.autopilot).toBe(false);
  });

  it("lets MIRA take the stick sooner from an explorer who is not alert", () => {
    const tired = { ...startMission(1), vigilance: { reactions: [], idleSeconds: 330, takeover: null } };
    const left = flySurvey(tired, AUTOPILOT_DELAY.drowsy + 0.1);
    expect(left.survey.autopilot).toBe(true);
  });

  it("maps the whole dune with MIRA alone, then hovers", () => {
    let state = startMission(1);
    for (let second = 0; second < 150; second += 1) {
      state = flySurvey(state, 1);
    }
    expect(mappedShare(state)).toBe(1);
    expect(state.survey.autopilot).toBe(false);
    expect(flySurvey(state, 1).survey).toMatchObject({ x: state.survey.x, z: state.survey.z });
  });
});

describe("surveyActivity", () => {
  it("tells what the survey drone is doing", () => {
    expect(surveyActivity(deploy(startMission(1), "drone1", false))).toBe("AU SOL");
    expect(surveyActivity(startMission(1))).toBe("EN VOL VERS LA DUNE 7");
    const over = flyingAt(ZONES.dune7.x, ZONES.dune7.z, 0);
    expect(surveyActivity({ ...over, survey: { ...over.survey, mapped: [1, 2] } })).toBe("CARTOGRAPHIE 2 / 32");
    expect(surveyActivity({ ...over, survey: { ...over.survey, autopilot: true } })).toBe("MIRA AUX COMMANDES");
    const all = DUNE_CELLS.map((_, index) => index);
    expect(surveyActivity({ ...over, survey: { ...over.survey, mapped: all } })).toBe("DUNE 7 CARTOGRAPHIEE");
  });
});
