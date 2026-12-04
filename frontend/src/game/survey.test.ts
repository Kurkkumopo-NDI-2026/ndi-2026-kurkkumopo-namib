import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import type { Command } from "./commands";
import { type Autopilot, type MachineId, type MissionState, type Stick, startMission } from "./state";
import {
  ALTITUDE,
  AUTOPILOT_DELAY,
  CLIMB_RATE,
  FOLLOW_DISTANCE,
  FOLLOW_PACE,
  MAPPING_CEILING,
  CELL_SIZE,
  DRONE_SPEED,
  DUNE_CELLS,
  flySurvey,
  LAUNCH,
  MIRA_PACE,
  mappedShare,
  SENSOR_RANGE,
  type Sight,
  sensorRange,
  surveyActivity,
  surveyCells,
  surveyDrone,
  TURN_RATE,
} from "./survey";
import { SITES } from "./sites";
import { inZone, PLAY_AREA, ZONES } from "./zones";

/** The explorer's stick: forward, right, up, and a turn of the heading. */
const steer = (state: MissionState, thrust: Stick, strafe: Stick = 0, climb: Stick = 0, yaw = 0): MissionState =>
  applyCommand(state, { type: "steer", thrust, strafe, climb, yaw });

const engage = (state: MissionState, autopilot: Autopilot | null): MissionState =>
  applyCommand(state, { type: "autopilot", autopilot } satisfies Command);

const deploy = (state: MissionState, machine: MachineId, deployed: boolean): MissionState =>
  applyCommand(state, { type: "deploy", machine, deployed });

/** The mission with drone 1 out, flown once so that the survey follows it, then placed and aimed. */
function flyingAt(x: number, z: number, heading: number, changes: Partial<MissionState> = {}): MissionState {
  const state = flySurvey({ ...startMission(1), ...changes }, 0.001);
  return { ...state, survey: { ...state.survey, x, z, heading } };
}

/** The mission some seconds later, one frame at a time, the stick left as it is. */
function wait(state: MissionState, seconds: number, sight?: Sight): MissionState {
  let current = state;
  for (let frame = 0; frame < seconds * 30; frame += 1) {
    current = flySurvey(current, 1 / 30, sight);
  }
  return current;
}

const gap = (state: MissionState, x: number, z: number): number => Math.hypot(state.survey.x - x, state.survey.z - z);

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
    expect(surveyDrone(startMission(1))).toEqual({ machine: "drone1", ...LAUNCH, autopilot: null });
    expect(LAUNCH).toMatchObject({ x: ZONES.helisurface.x, z: ZONES.helisurface.z, altitude: ALTITUDE.cruise });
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
    expect(surveyDrone(flown)).toEqual({
      machine: "drone1",
      x: 40,
      z: -30,
      heading: 1,
      altitude: ALTITUDE.cruise,
      autopilot: null,
    });
  });
});

describe("steer", () => {
  it("sets the stick, counts as an order and gives the drone back to the explorer", () => {
    const idle = { ...startMission(1), vigilance: { ...startMission(1).vigilance, idleSeconds: 50 } };
    const taken = { ...idle, survey: { ...idle.survey, idle: 30, autopilot: { mode: "mira" as const } } };
    const steered = steer(taken, 1, -1, 1);
    expect(steered.survey).toMatchObject({ thrust: 1, strafe: -1, climb: 1, idle: 0, autopilot: null });
    expect(steered.vigilance.idleSeconds).toBe(0);
  });

  it("turns the heading by the yaw of the order at once, at most a half turn, and ignores a yaw that is no number", () => {
    const north = flyingAt(0, 0, 0);
    expect(steer(north, 0, 0, 0, 0.3).survey.heading).toBeCloseTo(0.3);
    expect(steer(steer(north, 0, 0, 0, 3), 0, 0, 0, 3).survey.heading).toBeCloseTo(6 - 2 * Math.PI);
    expect(Math.abs(steer(north, 0, 0, 0, 9).survey.heading)).toBeCloseTo(Math.PI);
    expect(steer(north, 0, 0, 0, Number.NaN).survey.heading).toBe(0);
  });
});

describe("engage", () => {
  it("hands the drone to the autopilot with the stick back to neutral, as an order of the explorer", () => {
    const idle = { ...startMission(1), vigilance: { ...startMission(1).vigilance, idleSeconds: 50 } };
    const engaged = engage(steer(idle, 1, 1, 1), { mode: "goto", zone: "camp" });
    expect(engaged.survey).toMatchObject({ thrust: 0, strafe: 0, climb: 0, idle: 0, autopilot: { mode: "goto" } });
    expect(engaged.vigilance.idleSeconds).toBe(0);
    expect(engage(engaged, null).survey.autopilot).toBeNull();
  });
});

describe("sensorRange", () => {
  it("widens with the height up to a limit, and reads nothing above the mapping ceiling", () => {
    expect(sensorRange(ALTITUDE.floor)).toBeCloseTo(1.125);
    expect(sensorRange(ALTITUDE.cruise)).toBeCloseTo(4.5);
    expect(sensorRange(MAPPING_CEILING)).toBe(SENSOR_RANGE);
    expect(sensorRange(MAPPING_CEILING + 0.1)).toBe(0);
    expect(sensorRange(ALTITUDE.ceiling)).toBe(0);
  });
});

describe("flySurvey", () => {
  it("flies forward and back along the heading at the drone speed", () => {
    const start = steer(flyingAt(0, 0, 0), 1);
    expect(flySurvey(start, 2).survey).toMatchObject({ z: 0, heading: 0 });
    expect(flySurvey(start, 2).survey.x).toBeCloseTo(2 * DRONE_SPEED);
    const south = steer(flyingAt(0, 0, Math.PI / 2), -1);
    expect(flySurvey(south, 1).survey.z).toBeCloseTo(-DRONE_SPEED);
  });

  it("slides sideways without turning, right towards +z, and no faster on a diagonal", () => {
    const right = flySurvey(steer(flyingAt(0, 0, 0), 0, 1), 1).survey;
    expect(right).toMatchObject({ x: 0, heading: 0 });
    expect(right.z).toBeCloseTo(DRONE_SPEED);
    const left = flySurvey(steer(flyingAt(0, 0, Math.PI / 2), 0, -1), 1).survey;
    expect(left.x).toBeCloseTo(DRONE_SPEED);
    const diagonal = flySurvey(steer(flyingAt(0, 0, 0), 1, 1), 1).survey;
    expect(Math.hypot(diagonal.x, diagonal.z)).toBeCloseTo(DRONE_SPEED);
    expect(diagonal.x).toBeCloseTo(diagonal.z);
  });

  it("climbs and comes down at the climb rate, between the floor and the ceiling", () => {
    const up = flySurvey(steer(flyingAt(0, 0, 0), 0, 0, 1), 2).survey;
    expect(up.altitude).toBeCloseTo(ALTITUDE.cruise + 2 * CLIMB_RATE);
    expect(up).toMatchObject({ x: 0, z: 0 });
    expect(flySurvey(steer(flyingAt(0, 0, 0), 0, 0, 1), 60).survey.altitude).toBe(ALTITUDE.ceiling);
    expect(flySurvey(steer(flyingAt(0, 0, 0), 0, 0, -1), 60).survey.altitude).toBe(ALTITUDE.floor);
  });

  it("keeps the drone inside the play area", () => {
    const edge = steer(flyingAt(PLAY_AREA.maxX - 1, PLAY_AREA.minZ + 1, -Math.PI / 4), 1);
    expect(flySurvey(edge, 10).survey).toMatchObject({ x: PLAY_AREA.maxX, z: PLAY_AREA.minZ });
  });

  it("flies slower when the sortie left with a faulty kit", () => {
    const kit = { day: 1, checked: [], faulty: "radio" as const, level: 30, fixed: false, leavesAt: 360 };
    const slowed = steer(flyingAt(0, 0, 0, { kit }), 1);
    expect(flySurvey(slowed, 1).survey.x).toBeCloseTo(DRONE_SPEED * 0.75);
  });

  it("does nothing while a crisis is open, once the mission is over, or for no time", () => {
    const moving = steer(flyingAt(0, 0, 0), 1);
    const crisis = { id: 1, kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const waiting: MissionState = { ...moving, crises: [crisis] };
    expect(flySurvey(waiting, 1)).toBe(waiting);
    const won: MissionState = { ...moving, outcome: "won" };
    expect(flySurvey(won, 1)).toBe(won);
    expect(flySurvey(moving, 0)).toBe(moving);
  });

  it("forgets a flight once no drone flies, and starts the next one from the helisurface", () => {
    const away = steer(flyingAt(40, -30, 1), 1);
    const docked = flySurvey(deploy(away, "drone1", false), 1);
    expect(docked.survey).toMatchObject({ drone: null, x: 40, z: -30, autopilot: null });
    expect(flySurvey(docked, 1)).toBe(docked);
    const relaunched = flySurvey(deploy(docked, "drone1", true), 1);
    expect(relaunched.survey.drone).toBe("drone1");
    expect(relaunched.survey.x).toBeCloseTo(LAUNCH.x + Math.cos(LAUNCH.heading) * DRONE_SPEED);
  });

  it("forgets the flight of a drone recalled during a crisis, so that a relaunch starts from the helisurface", () => {
    const crisis = { id: 1, kind: "sandstorm" as const, title: "Tempête", options: [], secondsLeft: 30 };
    const away: MissionState = { ...flyingAt(40, -30, 1), crises: [crisis] };
    const docked = flySurvey(deploy(away, "drone1", false), 1);
    expect(docked.survey).toMatchObject({ drone: null, autopilot: null });
    const relaunched = flySurvey(deploy(docked, "drone1", true), 1);
    expect(surveyDrone(relaunched)).toMatchObject({ x: LAUNCH.x, z: LAUNCH.z });
  });

  it("starts drone 2 from the helisurface when it takes over from drone 1", () => {
    const both = deploy(engage(flyingAt(40, -30, 1), { mode: "map" }), "drone2", true);
    const handed = flySurvey(deploy(both, "drone1", false), 0.001);
    expect(handed.survey).toMatchObject({ drone: "drone2", x: LAUNCH.x, z: LAUNCH.z, autopilot: null });
  });

  it("maps the cells the drone passes over, once, for good", () => {
    const first = DUNE_CELLS[0];
    const over = flySurvey(steer(flyingAt(first.x - 10, first.z, 0), 1), 10 / DRONE_SPEED);
    expect(over.survey.mapped).toContain(0);
    expect(surveyCells(over)[0]).toEqual({ ...first, mapped: true });
    const again = flySurvey(steer(over, -1), 10 / DRONE_SPEED);
    expect(again.survey.mapped.filter((index) => index === 0)).toHaveLength(1);
    expect(surveyCells(again).filter(({ mapped }) => mapped).length).toBe(again.survey.mapped.length);
    expect(mappedShare(again)).toBe(again.survey.mapped.length / DUNE_CELLS.length);
  });

  it("skips no cell over a long frame", () => {
    const row = DUNE_CELLS.filter(({ z }) => z === DUNE_CELLS[0].z);
    const start = steer(flyingAt(row[0].x - 5, row[0].z, 0), 1);
    const across = flySurvey(start, 40 / DRONE_SPEED);
    expect(row.every((cell) => surveyCells(across).some((seen) => seen.x === cell.x && seen.mapped))).toBe(true);
  });

  it("maps a wider strip higher up, and nothing above the mapping ceiling", () => {
    const row = DUNE_CELLS.filter(({ z }) => z === DUNE_CELLS[0].z);
    const pass = (altitude: number) => {
      const start = steer(flyingAt(row[0].x - 5, row[0].z + CELL_SIZE, 0), 1);
      return flySurvey({ ...start, survey: { ...start.survey, altitude } }, 40 / DRONE_SPEED).survey.mapped.length;
    };
    expect(pass(ALTITUDE.cruise)).toBeGreaterThan(0);
    expect(pass(MAPPING_CEILING)).toBeGreaterThan(pass(ALTITUDE.cruise));
    expect(pass(MAPPING_CEILING + 1)).toBe(0);
  });

  it("lets MIRA fly towards the nearest cell left once the stick is neutral long enough", () => {
    const left = steer(flyingAt(LAUNCH.x, LAUNCH.z, Math.PI), 0);
    const waiting = wait(left, AUTOPILOT_DELAY.alert - 1);
    expect(waiting.survey).toMatchObject({ x: LAUNCH.x, autopilot: null });
    const taken = wait(waiting, 2);
    expect(taken.survey.autopilot).toEqual({ mode: "mira" });
    const later = flySurvey(taken, 1);
    const flown = Math.hypot(later.survey.x - taken.survey.x, later.survey.z - taken.survey.z);
    // Half the speed of the explorer, a little less in a straight line as she turns towards the cell.
    expect(flown).toBeLessThanOrEqual(DRONE_SPEED * MIRA_PACE);
    expect(flown).toBeGreaterThan(DRONE_SPEED * MIRA_PACE * 0.9);
    expect(steer(later, 0).survey.autopilot).toBeNull();
  });

  it("lets MIRA take the stick sooner from an explorer who is not alert", () => {
    const tired = { ...startMission(1), vigilance: { reactions: [], idleSeconds: 330, takeover: null } };
    const left = flySurvey(tired, AUTOPILOT_DELAY.drowsy + 0.1);
    expect(left.survey.autopilot).toEqual({ mode: "mira" });
  });

  it("maps the whole dune with MIRA alone, then hovers", () => {
    let state = startMission(1);
    for (let second = 0; second < 150; second += 1) {
      state = flySurvey(state, 1);
    }
    expect(mappedShare(state)).toBe(1);
    expect(state.survey.autopilot).toBeNull();
    expect(flySurvey(state, 1).survey).toMatchObject({ x: state.survey.x, z: state.survey.z });
  });

  it("maps the whole dune in one flight with mapping asked at once, before the battery calls the drone home", () => {
    let state = engage(startMission(1), { mode: "map" });
    let seconds = 0;
    while (mappedShare(state) < 1 && seconds < 200) {
      state = flySurvey(state, 1);
      seconds += 1;
    }
    expect(mappedShare(state)).toBe(1);
    // About two real minutes of battery: see the drain of the drones.
    expect(seconds).toBeLessThan(110);
  });

  it("maps the cells it passes over whoever flies, even far from the cruise height when asked to map", () => {
    const high = flyingAt(DUNE_CELLS[0].x, DUNE_CELLS[0].z, 0);
    const asked = engage({ ...high, survey: { ...high.survey, altitude: ALTITUDE.ceiling } }, { mode: "map" });
    const first = flySurvey(asked, 1);
    expect(first.survey.altitude).toBeCloseTo(ALTITUDE.ceiling - CLIMB_RATE);
    expect(first.survey.mapped).toEqual([]);
    const lower = wait(first, 10);
    expect(lower.survey.altitude).toBe(ALTITUDE.cruise);
    expect(lower.survey.mapped.length).toBeGreaterThan(0);
    expect(lower.survey.autopilot).toEqual({ mode: "map" });
  });
});

describe("the autopilot", () => {
  it("flies to a zone at full speed, turning towards it, then hovers there and gives the stick back", () => {
    const start = engage(flyingAt(LAUNCH.x, LAUNCH.z, 0), { mode: "goto", zone: "sampling" });
    const route = Math.hypot(ZONES.sampling.x - LAUNCH.x, ZONES.sampling.z - LAUNCH.z);
    const second = flySurvey(start, 1);
    expect(route - gap(second, ZONES.sampling.x, ZONES.sampling.z)).toBeCloseTo(DRONE_SPEED);
    expect(second.survey.heading).toBeCloseTo(TURN_RATE);
    const there = wait(second, route / DRONE_SPEED);
    expect(there.survey).toMatchObject({ x: ZONES.sampling.x, z: ZONES.sampling.z, autopilot: null });
    expect(there.survey.idle).toBeLessThan(AUTOPILOT_DELAY.drowsy);
    const heading = Math.atan2(ZONES.sampling.z - LAUNCH.z, ZONES.sampling.x - LAUNCH.x);
    expect(there.survey.heading).toBeCloseTo(heading);
    expect(flySurvey(there, 1).survey).toMatchObject({ x: ZONES.sampling.x, z: ZONES.sampling.z });
  });

  it("flies to a site discovered as to a zone", () => {
    const start = engage(flyingAt(LAUNCH.x, LAUNCH.z, 0), { mode: "goto", zone: "belvedere" });
    const route = Math.hypot(SITES.belvedere.x - LAUNCH.x, SITES.belvedere.z - LAUNCH.z);
    const there = wait(start, route / DRONE_SPEED + 3);
    expect(there.survey).toMatchObject({ x: SITES.belvedere.x, z: SITES.belvedere.z, autopilot: null });
  });

  it("flies to a zone slower with a faulty kit, at the cruise height", () => {
    const kit = { day: 1, checked: [], faulty: "radio" as const, level: 30, fixed: false, leavesAt: 360 };
    const start = engage(flyingAt(0, 0, 0, { kit }), { mode: "goto", zone: "dune7" });
    const low = { ...start, survey: { ...start.survey, altitude: ALTITUDE.floor } };
    const second = flySurvey(low, 1);
    expect(Math.hypot(second.survey.x, second.survey.z)).toBeCloseTo(DRONE_SPEED * 0.75);
    expect(second.survey.altitude).toBeCloseTo(ALTITUDE.floor + CLIMB_RATE);
  });

  it("keeps station behind a machine it follows, at its speed, facing it, turning with it", () => {
    const out = deploy(flyingAt(0, 0, 0), "mule", true);
    const followed = engage(out, { mode: "follow", machine: "mule" });
    let mule = { x: 30, z: 0, heading: 0 };
    const sight: Sight = (id) => (id === "mule" ? mule : null);
    let state = wait(followed, 15, sight);
    expect(gap(state, 30 - FOLLOW_DISTANCE, 0)).toBeLessThan(0.01);
    expect(state.survey.heading).toBeCloseTo(0);
    expect(state.survey.autopilot).toEqual({ mode: "follow", machine: "mule" });
    mule = { x: 30, z: 20, heading: Math.PI / 2 };
    state = wait(state, 15, sight);
    expect(gap(state, 30, 20 - FOLLOW_DISTANCE)).toBeLessThan(0.01);
    expect(state.survey.heading).toBeCloseTo(Math.PI / 2);
    const before = { ...state.survey };
    mule = { x: 33, z: 20, heading: 0 };
    const caught = flySurvey(state, 1, sight);
    expect(gap(caught, before.x, before.z)).toBeCloseTo(DRONE_SPEED * FOLLOW_PACE);
  });

  it("stops following and hovers once the machine docks, is out of sight, or is the survey drone itself", () => {
    const out = deploy(flyingAt(0, 0, 0), "mule", true);
    const sight: Sight = () => ({ x: 30, z: 0, heading: 0 });
    const following = engage(out, { mode: "follow", machine: "mule" });
    const docked = flySurvey(deploy(following, "mule", false), 1, sight);
    expect(docked.survey).toMatchObject({ x: 0, z: 0, autopilot: null });
    expect(docked.survey.idle).toBeLessThan(1);
    expect(flySurvey(following, 1).survey.autopilot).toBeNull();
    const self = engage(out, { mode: "follow", machine: "drone1" });
    expect(flySurvey(self, 1, sight).survey.autopilot).toBeNull();
    expect(flySurvey(following, 1, sight).survey.autopilot).toEqual({ mode: "follow", machine: "mule" });
  });

  it("stops when the drone lands or another one takes over the survey", () => {
    const going = engage(deploy(flyingAt(0, 0, 0), "drone2", true), { mode: "goto", zone: "dune7" });
    expect(flySurvey(deploy(going, "drone1", false), 1).survey).toMatchObject({ drone: "drone2", autopilot: null });
    const alone = engage(flyingAt(0, 0, 0), { mode: "goto", zone: "dune7" });
    expect(flySurvey(deploy(alone, "drone1", false), 1).survey).toMatchObject({ drone: null, autopilot: null });
  });

  it("holds the drone where it is on a stop, until MIRA takes it again", () => {
    const going = flySurvey(engage(flyingAt(0, 0, 0), { mode: "goto", zone: "dune7" }), 1);
    const held = engage(going, null);
    const later = wait(held, AUTOPILOT_DELAY.alert - 1);
    expect(later.survey).toMatchObject({ x: going.survey.x, z: going.survey.z, autopilot: null });
  });
});

describe("surveyActivity", () => {
  it("tells what the survey drone is doing", () => {
    expect(surveyActivity(deploy(startMission(1), "drone1", false))).toBe("AU SOL");
    expect(surveyActivity(startMission(1))).toBe("EN VOL VERS LA DUNE 7");
    const over = flyingAt(ZONES.dune7.x, ZONES.dune7.z, 0);
    expect(surveyActivity({ ...over, survey: { ...over.survey, mapped: [1, 2] } })).toBe("CARTOGRAPHIE 2 / 32");
    expect(surveyActivity({ ...over, survey: { ...over.survey, autopilot: { mode: "mira" } } })).toBe("MIRA AUX COMMANDES");
    expect(surveyActivity({ ...over, survey: { ...over.survey, autopilot: { mode: "map" } } })).toBe("AUTOPILOTE");
    const all = DUNE_CELLS.map((_, index) => index);
    expect(surveyActivity({ ...over, survey: { ...over.survey, mapped: all } })).toBe("DUNE 7 CARTOGRAPHIEE");
  });
});
