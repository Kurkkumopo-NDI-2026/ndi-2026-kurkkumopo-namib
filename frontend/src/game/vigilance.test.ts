import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "./state";
import { heedOrder, noteReaction, REACTIONS_KEPT, runVigilance } from "./vigilance";

describe("noteReaction", () => {
  it("notes the seconds a crisis took out of the seconds allowed, keeping only the last few", () => {
    let state = startMission(1);
    for (let seconds = 1; seconds <= 5; seconds += 1) {
      state = noteReaction(state, seconds, 30);
    }
    expect(state.vigilance.reactions).toHaveLength(REACTIONS_KEPT);
    expect(state.vigilance.reactions).toEqual([
      { seconds: 3, allowed: 30 },
      { seconds: 4, allowed: 30 },
      { seconds: 5, allowed: 30 },
    ]);
  });
});

describe("runVigilance", () => {
  it("counts the real seconds since the last order", () => {
    const state = runVigilance(runVigilance(startMission(1), 12.5), 7.5);
    expect(state.vigilance.idleSeconds).toBe(20);
  });

  it("changes nothing without time, or once the mission is over", () => {
    const calm = startMission(1);
    expect(runVigilance(calm, 0)).toBe(calm);
    const lost: MissionState = { ...calm, outcome: "lost" };
    expect(runVigilance(lost, 60)).toBe(lost);
  });
});

describe("heedOrder", () => {
  it("starts the idle time again from zero", () => {
    const idle = runVigilance(startMission(1), 90);
    expect(heedOrder(idle).vigilance).toEqual({ ...idle.vigilance, idleSeconds: 0 });
  });

  it("leaves the mission as it is when the explorer was not idle", () => {
    const fresh = startMission(1);
    expect(heedOrder(fresh)).toBe(fresh);
  });
});
