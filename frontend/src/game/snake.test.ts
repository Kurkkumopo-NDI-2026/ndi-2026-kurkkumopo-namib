import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { carryOn, keepAway, SNAKE_DRONE_COST, SNAKE_MINUTES, scoutWatching, trackSnake, watchSnake } from "./snake";
import { DAY_END, type Machine, type MachineId, type MachineStatus, type MissionState, startMission } from "./state";

const NINE = 9 * 60;

/** The demo mission at nine, the scout out, the mule sent out too. */
function morning(seed = 2019): MissionState {
  return applyCommand({ ...startMission(seed), minute: NINE }, { type: "deploy", machine: "mule", deployed: true });
}

function withMachine(state: MissionState, id: MachineId, changes: Partial<Machine>): MissionState {
  return { ...state, machines: { ...state.machines, [id]: { ...state.machines[id], ...changes } } };
}

describe("scoutWatching", () => {
  it("watches while the scout is out and working", () => {
    expect(scoutWatching(startMission(1))).toBe(true);
    expect(scoutWatching(withMachine(startMission(1), "scout", { deployed: false }))).toBe(false);
    expect(scoutWatching(withMachine(startMission(1), "scout", { status: "down" }))).toBe(false);
  });
});

describe("keepAway", () => {
  it("calls the robots at work back for an hour, and remembers which ones", () => {
    const state = keepAway(startMission(1));
    expect(state.snake).toEqual({ day: 1, until: 5 * 60 + SNAKE_MINUTES, recalled: ["scout"] });
    expect(state.machines.scout.deployed).toBe(false);
    expect(state.machines.drone1.deployed).toBe(true);
  });

  it("never keeps them past dusk", () => {
    expect(keepAway({ ...morning(), minute: DAY_END - 10 }).snake?.until).toBe(DAY_END);
  });
});

describe("carryOn", () => {
  it("damages a robot at work now and then, never more than degraded", () => {
    const statuses = new Set<MachineStatus>();
    for (let seed = 0; seed < 40; seed += 1) {
      const { mule, scout } = carryOn(morning(seed)).machines;
      statuses.add(mule.status).add(scout.status);
    }
    expect(statuses).toEqual(new Set(["ok", "degraded"]));
  });

  it("leaves docked robots alone without a draw, and does not mend a damaged one", () => {
    const docked = withMachine(startMission(1), "scout", { deployed: false });
    expect(carryOn(docked)).toEqual(docked);
    for (let seed = 0; seed < 20; seed += 1) {
      const down = withMachine(morning(seed), "scout", { status: "down" });
      expect(carryOn(down).machines.scout.status).toBe("down");
    }
  });
});

describe("trackSnake", () => {
  it("sends a docked drone after the snake, which costs it battery, and leaves the robots at work", () => {
    const state = trackSnake(morning());
    expect(state.machines.drone2).toMatchObject({ deployed: false, battery: 100 - SNAKE_DRONE_COST });
    expect(state.machines.mule).toEqual(morning().machines.mule);
    expect(state.seed).toBe(2019);
  });

  it("takes its chances like carrying on without a drone charged enough", () => {
    const low = withMachine(morning(), "drone2", { battery: 40 });
    expect(trackSnake(low)).toEqual(carryOn(low));
    const broken = withMachine(morning(), "drone2", { status: "down" });
    expect(trackSnake(broken)).toEqual(carryOn(broken));
  });
});

describe("watchSnake", () => {
  it("changes nothing without a snake", () => {
    const calm = morning();
    expect(watchSnake(calm)).toBe(calm);
  });

  it("keeps the robots docked while the snake is near", () => {
    const kept = keepAway(morning());
    const sent = applyCommand(kept, { type: "deploy", machine: "mule", deployed: true });
    expect(watchSnake({ ...sent, minute: NINE + 30 }).machines.mule.deployed).toBe(false);
  });

  it("sends the robots it called back out again once it is gone, but not a broken down one", () => {
    const kept = withMachine(keepAway(morning()), "scout", { status: "down" });
    const gone = watchSnake({ ...kept, minute: NINE + SNAKE_MINUTES });
    expect(gone.snake).toBeNull();
    expect(gone.machines.mule.deployed).toBe(true);
    expect(gone.machines.scout.deployed).toBe(false);
  });

  it("is gone over the night, the robots left docked", () => {
    const night = watchSnake({ ...keepAway(morning()), day: 2, minute: 5 * 60 });
    expect(night.snake).toBeNull();
    expect(night.machines.mule.deployed).toBe(false);
  });
});
