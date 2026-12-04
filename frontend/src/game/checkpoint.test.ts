import { describe, expect, it } from "vitest";
import { dawnOf, raidStart, restart } from "./checkpoint";
import { decide } from "./decisions";
import { DAY_END, DAY_START, type MissionState, startMission } from "./state";
import { nextDay, tick } from "./tick";

/** A day played one mission minute at a time, every crisis answered with the same option as soon as it opens. */
function playDay(dawn: MissionState, option: number): MissionState {
  let state = dawn;
  while (state.minute < DAY_END && state.outcome === "running") {
    const crisis = state.crises[0];
    state = crisis ? decide(state, crisis.id, Math.min(option, crisis.options.length - 1)) : tick(state, 1);
  }
  return state;
}

describe("checkpoint", () => {
  it("starts a raid at its first dawn, with nothing played again", () => {
    expect(raidStart(2019)).toEqual({ dawn: startMission(2019), restarts: 0 });
  });

  it("moves to the dawn of each new day, the restarts kept", () => {
    const dawn = nextDay({ ...startMission(2019), minute: DAY_END });
    expect(dawnOf({ ...raidStart(2019), restarts: 2 }, dawn)).toEqual({ dawn, restarts: 2 });
  });

  it("gives the mission back as it stood at dawn, and counts one more restart", () => {
    const dawn = nextDay({ ...startMission(2019), minute: DAY_END });
    const checkpoint = dawnOf(raidStart(2019), dawn);
    const again = restart(checkpoint);
    expect(again.mission).toBe(dawn);
    expect(again.checkpoint).toEqual({ dawn, restarts: 1 });
    expect(restart(again.checkpoint).checkpoint.restarts).toBe(2);
  });

  it("replays the day the same way when the explorer acts the same, and differently when he does not", () => {
    const dawn = nextDay(playDay(startMission(2019), 2));
    expect(dawn).toMatchObject({ day: 2, minute: DAY_START });
    const first = playDay(dawn, 2);
    const replayed = playDay(restart(dawnOf(raidStart(2019), dawn)).mission, 2);
    expect(replayed).toEqual(first);
    expect(first.incidents.filter(({ day }) => day === 2)).not.toEqual([]);
    expect(playDay(dawn, 0)).not.toEqual(first);
  });
});
