import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import type { Command } from "./commands";
import { type Autopilot, DAY_SECONDS, type MachineId, type MissionState, type Stick, startMission } from "./state";
import {
  ALTITUDE,
  AUTOPILOT_DELAY,
  CANYON_VIEWS,
  canyonViews,
  CLIMB_RATE,
  DRONE_SPEED,
  FOLLOW_DISTANCE,
  FOLLOW_PACE,
  flySurvey,
  LAUNCH,
  MAPPING_CEILING,
  MIRA_PACE,
  nextView,
  PHOTO_RANGE,
  photoRange,
  photograph,
  type Sight,
  shotShare,
  surveyActivity,
  surveyDrone,
  TURN_RATE,
  viewInFrame,
} from "./survey";
import { SITES } from "./sites";
import { PLAY_AREA, ZONES } from "./zones";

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

const [BELVEDERE, SEEP, MOUTH] = CANYON_VIEWS;

/** The mission with drone 1 out some metres east of a view, at a height, and some views already photographed. */
function besideView(
  view: { x: number; z: number },
  metres: number,
  altitude: number = ALTITUDE.cruise,
  shots: readonly number[] = [],
): MissionState {
  const state = flyingAt(view.x + metres, view.z, 0);
  return { ...state, survey: { ...state.survey, altitude, shots } };
}

describe("CANYON_VIEWS", () => {
  it("are the belvedere, the seep and the mouth of the canyon, at their sites", () => {
    expect(CANYON_VIEWS.map(({ site, label }) => [site, label])).toEqual([
      ["belvedere", "BELVEDERE"],
      ["seep", "SOURCE"],
      ["mouth", "EMBOUCHURE"],
    ]);
    for (const view of CANYON_VIEWS) {
      expect(view).toMatchObject({ x: SITES[view.site].x, z: SITES[view.site].z });
    }
  });
});

describe("canyonViews and shotShare", () => {
  it("tell which views are photographed, and their share", () => {
    const shot = { ...startMission(1), survey: { ...startMission(1).survey, shots: [2] } };
    expect(canyonViews(shot).map(({ shot: taken }) => taken)).toEqual([false, false, true]);
    expect(canyonViews(shot)[2]).toMatchObject(MOUTH);
    expect(shotShare(startMission(1))).toBe(0);
    expect(shotShare(shot)).toBeCloseTo(1 / 3);
  });
});

describe("surveyDrone", () => {
  it("is drone 1 on the helisurface, facing the first view of the canyon, when the raid starts", () => {
    expect(surveyDrone(startMission(1))).toEqual({ machine: "drone1", ...LAUNCH, autopilot: null });
    expect(LAUNCH).toMatchObject({ x: ZONES.helisurface.x, z: ZONES.helisurface.z, altitude: ALTITUDE.cruise });
    expect(LAUNCH.heading).toBeCloseTo(Math.atan2(BELVEDERE.z - LAUNCH.z, BELVEDERE.x - LAUNCH.x));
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

describe("photoRange", () => {
  it("shows the photo range up to the mapping ceiling, and nothing above it", () => {
    expect(photoRange(ALTITUDE.floor)).toBe(PHOTO_RANGE);
    expect(photoRange(MAPPING_CEILING)).toBe(PHOTO_RANGE);
    expect(photoRange(MAPPING_CEILING + 0.1)).toBe(0);
    expect(photoRange(ALTITUDE.ceiling)).toBe(0);
  });
});

describe("nextView", () => {
  it("is the nearest view left to the survey drone, or to the helisurface without one, and none once all are shot", () => {
    expect(nextView(startMission(1))).toBe(BELVEDERE);
    expect(nextView(besideView(MOUTH, 5))).toBe(MOUTH);
    expect(nextView(besideView(MOUTH, 5, ALTITUDE.cruise, [2]))).toBe(SEEP);
    expect(nextView(deploy(startMission(1), "drone1", false))).toBe(BELVEDERE);
    expect(nextView(besideView(MOUTH, 5, ALTITUDE.cruise, [0, 1, 2]))).toBeNull();
  });
});

describe("viewInFrame", () => {
  it("is the view left within the photo range of the drone, low enough", () => {
    expect(viewInFrame(besideView(SEEP, PHOTO_RANGE))).toBe(SEEP);
    expect(viewInFrame(besideView(SEEP, 5, MAPPING_CEILING))).toBe(SEEP);
    expect(viewInFrame(startMission(1))).toBeNull();
    expect(viewInFrame(besideView(SEEP, PHOTO_RANGE + 0.1))).toBeNull();
    expect(viewInFrame(besideView(SEEP, 5, MAPPING_CEILING + 1))).toBeNull();
    expect(viewInFrame(besideView(SEEP, 5, ALTITUDE.cruise, [1]))).toBeNull();
    expect(viewInFrame(deploy(besideView(SEEP, 5), "drone1", false))).toBeNull();
  });
});

describe("photograph", () => {
  it("keeps the photo of a view in the frame, once, as a command of the explorer", () => {
    const shot = applyCommand(besideView(SEEP, 10), { type: "photo" });
    expect(shot.survey.shots).toEqual([1]);
    const again = photograph(shot);
    expect(again).toBe(shot);
    expect(photograph(besideView(MOUTH, 3, ALTITUDE.floor, [1])).survey.shots).toEqual([1, 2]);
  });

  it("loses a photo of nothing, taken too high, or without a drone", () => {
    const far = besideView(SEEP, 20);
    expect(photograph(far)).toBe(far);
    const high = besideView(SEEP, 5, ALTITUDE.ceiling);
    expect(photograph(high)).toBe(high);
    const landed = deploy(besideView(SEEP, 5), "drone1", false);
    expect(photograph(landed)).toBe(landed);
  });

  it("loses a photo taken above the ceiling even right over the view, by the explorer or by MIRA", () => {
    const over = besideView(SEEP, 0, ALTITUDE.ceiling);
    expect(photograph(over)).toBe(over);
    const engaged = { ...over, survey: { ...over.survey, autopilot: { mode: "map" as const } } };
    expect(flySurvey(engaged, 0.1).survey.shots).toEqual([]);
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

  it("takes no photo by flying over a view with the stick", () => {
    const start = steer(flyingAt(BELVEDERE.x - 10, BELVEDERE.z, 0), 1);
    const over = flySurvey(start, 20 / DRONE_SPEED);
    expect(over.survey.x).toBeCloseTo(BELVEDERE.x + 10);
    expect(over.survey.shots).toEqual([]);
  });

  it("lets MIRA fly towards the nearest view left once the stick is neutral long enough", () => {
    const left = steer(flyingAt(LAUNCH.x, LAUNCH.z, Math.PI), 0);
    const waiting = wait(left, AUTOPILOT_DELAY.alert - 1);
    expect(waiting.survey).toMatchObject({ x: LAUNCH.x, autopilot: null });
    const taken = wait(waiting, 2);
    expect(taken.survey.autopilot).toEqual({ mode: "mira" });
    const later = flySurvey(taken, 1);
    const flown = Math.hypot(later.survey.x - taken.survey.x, later.survey.z - taken.survey.z);
    // Slower than the explorer, a little less in a straight line as she turns towards the view.
    expect(flown).toBeLessThanOrEqual(DRONE_SPEED * MIRA_PACE);
    expect(flown).toBeGreaterThan(DRONE_SPEED * MIRA_PACE * 0.9);
    expect(steer(later, 0).survey.autopilot).toBeNull();
  });

  it("lets MIRA take the stick sooner from an explorer who is not alert", () => {
    const tired = { ...startMission(1), vigilance: { reactions: [], idleSeconds: 1.2 * DAY_SECONDS, takeover: null } };
    const left = flySurvey(tired, AUTOPILOT_DELAY.drowsy + 0.1);
    expect(left.survey.autopilot).toEqual({ mode: "mira" });
  });

  it("photographs every view with MIRA alone, then hovers", () => {
    let state = startMission(1);
    for (let second = 0; second < 150; second += 1) {
      state = flySurvey(state, 1);
    }
    expect(shotShare(state)).toBe(1);
    expect(state.survey.autopilot).toBeNull();
    expect(flySurvey(state, 1).survey).toMatchObject({ x: state.survey.x, z: state.survey.z });
  });

  it("photographs every view in one flight with the photos asked at once, before the battery calls the drone home", () => {
    let state = engage(startMission(1), { mode: "map" });
    let seconds = 0;
    while (shotShare(state) < 1 && seconds < 200) {
      state = flySurvey(state, 1);
      seconds += 1;
    }
    expect(state.survey.shots).toEqual([0, 1, 2]);
    // About two real minutes of battery: see the drain of the drones.
    expect(seconds).toBeLessThan(110);
  });

  it("takes the photo itself once the view is in the frame, coming down under the mapping ceiling first", () => {
    const asked = engage(besideView(BELVEDERE, 5, ALTITUDE.ceiling), { mode: "map" });
    const first = flySurvey(asked, 1);
    expect(first.survey.altitude).toBeCloseTo(ALTITUDE.ceiling - CLIMB_RATE);
    expect(first.survey.shots).toEqual([]);
    const lower = wait(first, 10);
    expect(lower.survey.shots).toEqual([0]);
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
    expect(surveyActivity(startMission(1))).toBe("PHOTOS DU CANYON 0 / 3");
    expect(surveyActivity(besideView(BELVEDERE, 5, ALTITUDE.cruise, [2]))).toBe("VUE DANS LE CADRE");
    expect(surveyActivity(besideView(BELVEDERE, 5, ALTITUDE.cruise, [0, 2]))).toBe("PHOTOS DU CANYON 2 / 3");
    const over = besideView(BELVEDERE, 0);
    expect(surveyActivity({ ...over, survey: { ...over.survey, autopilot: { mode: "mira" } } })).toBe("MIRA AUX COMMANDES");
    expect(surveyActivity({ ...over, survey: { ...over.survey, autopilot: { mode: "map" } } })).toBe("AUTOPILOTE");
    expect(surveyActivity(besideView(BELVEDERE, 5, ALTITUDE.cruise, [0, 1, 2]))).toBe("CANYON PHOTOGRAPHIE");
  });
});
