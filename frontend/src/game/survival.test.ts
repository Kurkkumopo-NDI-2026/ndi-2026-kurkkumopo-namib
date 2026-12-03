import { describe, expect, it } from "vitest";
import { applyCommand } from "./commands";
import { runCountdown } from "./decisions";
import { DAY_END, DAY_START, type MissionState, RAID_DAYS, startMission } from "./state";
import { BODY_TEMPERATURE, HEAT_STROKE, isCooled, NIGHT_WATER, survive } from "./survival";
import { tick } from "./tick";

const NOON = 12 * 60;
const HOTTEST = 14 * 60;

function at(minute: number, changes: Partial<MissionState> = {}): MissionState {
  return { ...startMission(1), minute, ...changes };
}

function uncooled(state: MissionState): MissionState {
  return applyCommand(state, { type: "standby", device: "climate", standby: true });
}

/** Lets the minutes go by within the day, one minute at a time. */
function live(state: MissionState, minutes: number): MissionState {
  let current = state;
  for (let step = 0; step < minutes; step += 1) {
    current = survive({ ...current, minute: current.minute + 1 }, 1, current);
  }
  return current;
}

describe("isCooled", () => {
  it("cools the cockpit while the air conditioning runs on the energy of the camp", () => {
    expect(isCooled(startMission(1))).toBe(true);
    expect(isCooled(uncooled(startMission(1)))).toBe(false);
    expect(isCooled({ ...startMission(1), resources: { ...startMission(1).resources, energy: 0 } })).toBe(false);
  });
});

describe("survive", () => {
  it("drinks more in the hot hours than at dawn", () => {
    const dawn = 12 - live(at(DAY_START), 60).resources.water;
    const afternoon = 12 - live(at(NOON), 60).resources.water;
    expect(dawn).toBeGreaterThan(0);
    expect(afternoon).toBeGreaterThan(dawn * 1.5);
  });

  it("drinks twice as much when the cockpit is not cooled", () => {
    const cooled = 12 - live(at(NOON), 60).resources.water;
    const hot = 12 - live(uncooled(at(NOON)), 60).resources.water;
    expect(hot).toBeCloseTo(cooled * 2);
  });

  it("gets hydration back while there is water", () => {
    const thirsty = at(NOON, { explorer: { hydration: 50, temperature: 37 } });
    expect(live(thirsty, 20).explorer.hydration).toBe(60);
    expect(live(thirsty, 200).explorer.hydration).toBe(100);
  });

  it("dries out once the water is gone, until the mission is lost", () => {
    const dry = at(NOON, { resources: { ...startMission(1).resources, water: 0 } });
    const later = live(dry, 60);
    expect(later.explorer.hydration).toBeLessThan(80);
    expect(later.outcome).toBe("running");
    const lost = live(dry, 300);
    expect(lost).toMatchObject({ outcome: "lost", lossReason: "water" });
    expect(lost.explorer.hydration).toBe(0);
  });

  it("heats up in a hot cockpit that is not cooled, with time to react", () => {
    const hot = uncooled(at(HOTTEST));
    expect(live(hot, 30).explorer.temperature).toBeGreaterThan(BODY_TEMPERATURE + 0.5);
    expect(live(hot, 60).outcome).toBe("running");
    const stroke = live(hot, 120);
    expect(stroke).toMatchObject({ outcome: "lost", lossReason: "heat" });
    expect(stroke.explorer.temperature).toBeGreaterThanOrEqual(HEAT_STROKE);
  });

  it("does not heat up at dawn even without air conditioning", () => {
    expect(live(uncooled(at(DAY_START)), 60).explorer.temperature).toBe(BODY_TEMPERATURE);
  });

  it("cools back down to the body temperature once the cockpit is cooled", () => {
    const feverish = at(HOTTEST, { explorer: { hydration: 100, temperature: 39 } });
    expect(live(feverish, 20).explorer.temperature).toBeCloseTo(38);
    expect(live(feverish, 120).explorer.temperature).toBe(BODY_TEMPERATURE);
  });

  it("drinks the night's water in one go and rests the body", () => {
    const dusk = at(DAY_END, { explorer: { hydration: 90, temperature: 38.5 } });
    const dawn = survive({ ...dusk, day: 2, minute: DAY_START }, 1, dusk);
    expect(dawn.resources.water).toBeCloseTo(12 - NIGHT_WATER);
    expect(dawn.explorer).toEqual({ hydration: 90, temperature: BODY_TEMPERATURE });
  });

  it("goes thirsty over a night without enough water", () => {
    const dusk = at(DAY_END, { resources: { ...startMission(1).resources, water: NIGHT_WATER / 2 } });
    const dawn = survive({ ...dusk, day: 2, minute: DAY_START }, 1, dusk);
    expect(dawn.resources.water).toBe(0);
    expect(dawn.explorer.hydration).toBe(80);
    expect(dawn.outcome).toBe("running");
  });

  it("leaves a mission that is over alone", () => {
    const won: MissionState = { ...startMission(1), outcome: "won" };
    expect(survive(won, 60, won)).toBe(won);
  });
});

describe("survival over the raid", () => {
  const DAY = DAY_END - DAY_START;
  /** Lets the raid go by, and the countdown of every crisis run out. */
  function raid(start: MissionState): MissionState {
    let state = start;
    for (let minute = 0; minute < RAID_DAYS * DAY && state.outcome === "running"; minute += 1) {
      state = tick(runCountdown(state, 60), 1);
    }
    return state;
  }

  it("lets a careful player end the four days with a little water left", () => {
    // Seed 2 brings a single crisis over the four days: the water is spent on drinking alone.
    const end = raid(startMission(2));
    expect(end.outcome).toBe("won");
    expect(end.resources.water).toBeGreaterThan(1);
    expect(end.resources.water).toBeLessThan(3);
  });

  it("runs out of water or overheats without air conditioning", () => {
    expect(raid(uncooled(startMission(1))).outcome).toBe("lost");
  });
});
