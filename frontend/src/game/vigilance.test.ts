import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { openCrisis, runCountdown } from "./decisions";
import { DAY_SECONDS, type MissionState, startMission } from "./state";
import { HEAT_STROKE } from "./survival";
import {
  countdownPace,
  heedOrder,
  MIRA_HASTE,
  noteReaction,
  REACTIONS_KEPT,
  runVigilance,
  takeOver,
  VIGILANCE_LABELS,
  vigilanceLevel,
  vigilanceScore,
  vitalReport,
} from "./vigilance";

/** A mission where the explorer took these seconds out of 30 on the last crises, then stayed idle. */
function behaved(reactions: readonly number[], idleSeconds = 0): MissionState {
  const answered = reactions.reduce((state, seconds) => noteReaction(state, seconds, 30), startMission(1));
  return runVigilance(answered, idleSeconds);
}

describe("vigilanceScore and vigilanceLevel", () => {
  it("keeps alert a fresh explorer, and one who answers within a few seconds and gives an order now and then", () => {
    expect(vigilanceScore(startMission(1))).toBe(100);
    const prompt = behaved([4, 6, 9], 60);
    expect(vigilanceScore(prompt)).toBe(100);
    expect(vigilanceLevel(prompt)).toBe("alert");
  });

  it("tires the explorer who lets the countdowns run close to zero", () => {
    expect(vigilanceScore(behaved([27]))).toBe(57);
    expect(vigilanceLevel(behaved([25, 27, 26]))).toBe("tired");
  });

  it("forgives a single late answer among prompt ones", () => {
    expect(vigilanceLevel(behaved([5, 30, 6]))).toBe("alert");
  });

  it("tires the explorer who missed a countdown, or gave no order for minutes", () => {
    expect(vigilanceLevel(behaved([30]))).toBe("tired");
    expect(vigilanceLevel(behaved([], 0.85 * DAY_SECONDS))).toBe("alert");
    expect(vigilanceLevel(behaved([], 1.05 * DAY_SECONDS))).toBe("tired");
    expect(vigilanceScore(behaved([], 3600))).toBe(60);
  });

  it("finds unresponsive the explorer idle for minutes who missed a countdown", () => {
    expect(vigilanceLevel(behaved([30], 0.5 * DAY_SECONDS))).toBe("tired");
    expect(vigilanceLevel(behaved([30], 0.65 * DAY_SECONDS))).toBe("unresponsive");
    expect(vigilanceScore(behaved([30, 30, 30], 2 * DAY_SECONDS))).toBe(10);
  });

  it("lowers vigilance as the explorer dries out and heats up", () => {
    const body = (hydration: number, temperature: number) => ({ ...startMission(1), explorer: { hydration, temperature } });
    expect(vigilanceScore(body(60, 37.9))).toBe(100);
    expect(vigilanceScore(body(25, 37))).toBe(90);
    expect(vigilanceScore(body(100, 39))).toBe(88);
    expect(vigilanceScore(body(0, HEAT_STROKE))).toBe(55);
    expect(vigilanceScore({ ...behaved([30, 30], 900), explorer: { hydration: 0, temperature: HEAT_STROKE } })).toBe(0);
  });

  it("names the three levels in French", () => {
    expect(VIGILANCE_LABELS).toEqual({ alert: "Vigilant", tired: "Fatigué", unresponsive: "Sans réaction" });
  });
});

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

describe("takeOver and countdownPace", () => {
  const takeover = { crisis: 1, title: "Tempête", option: "Tout mettre à l'abri", level: "tired" as const };

  it("keeps the crisis MIRA closed in the explorer's place, until the next one is closed", () => {
    const taken = takeOver(startMission(1), takeover);
    expect(taken.vigilance.takeover).toEqual(takeover);
    expect(noteReaction(taken, 3, 30).vigilance.takeover).toBeNull();
  });

  it("hurries the countdown only for an unresponsive explorer", () => {
    expect(countdownPace("alert")).toBe(1);
    expect(countdownPace("tired")).toBe(1);
    expect(countdownPace("unresponsive")).toBe(MIRA_HASTE);
  });
});

describe("vitalReport", () => {
  it("reports a fresh mission: an alert explorer, fit and cooled, deciding for himself", () => {
    expect(vitalReport(startMission(2019))).toEqual({
      day: 1,
      minute: 300,
      vigilanceScore: 100,
      vigilanceLevel: "alert",
      reactions: [],
      idleSeconds: 0,
      hydration: 100,
      temperature: 37,
      cooled: true,
      miraInCharge: false,
      takeover: null,
    });
  });

  it("reports an explorer who missed two countdowns, the second one decided by MIRA", () => {
    const first = runCountdown(runVigilance(openCrisis({ ...startMission(2019), minute: 700.4 }, "sandstorm"), 60), 30);
    const second = runCountdown(runVigilance(openCrisis(first, "sandstorm"), DAY_SECONDS / 2), 10);
    const hot = applyCommand(second, { type: "standby", device: "climate", standby: true });
    const report = vitalReport({ ...runVigilance(hot, 30.7), explorer: { hydration: 81.6, temperature: 37.84 } });
    expect(report).toEqual({
      day: 1,
      minute: 700,
      vigilanceScore: 50,
      vigilanceLevel: "tired",
      reactions: [
        { seconds: 30, allowed: 30 },
        { seconds: 30, allowed: 30 },
      ],
      idleSeconds: 30,
      hydration: 82,
      temperature: 37.8,
      cooled: false,
      miraInCharge: true,
      takeover: {
        crisis: 2,
        title: "Tempête de sable sur le camp",
        option: "Tout mettre à l'abri : rappeler les robots, replier les panneaux, freiner les éoliennes",
        level: "unresponsive",
      },
    });
    expect(JSON.parse(JSON.stringify(report))).toEqual(report);
  });
});
