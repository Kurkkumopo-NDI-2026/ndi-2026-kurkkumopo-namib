import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { formatClock, HUD_FIELDS, hudReadouts } from "./hud";

const mission = startMission(1);

describe("formatClock", () => {
  it("pads hours and minutes", () => {
    expect(formatClock(5 * 60 + 4)).toBe("05:04");
    expect(formatClock(0)).toBe("00:00");
  });

  it("ignores fractions of a minute", () => {
    expect(formatClock(14 * 60 + 59.9)).toBe("14:59");
  });

  it("wraps around midnight in both directions", () => {
    expect(formatClock(24 * 60 + 61)).toBe("01:01");
    expect(formatClock(-1)).toBe("23:59");
  });
});

describe("hudReadouts", () => {
  it("gives a text for every field of the visor", () => {
    expect(Object.keys(hudReadouts(mission)).sort()).toEqual([...HUD_FIELDS].sort());
  });

  it("writes values with their units", () => {
    expect(hudReadouts({ ...mission, day: 3, minute: 14 * 60 })).toMatchObject({
      day: "Jour 3 / 4 · Désert du Namib",
      clock: "14:00",
      air: "47 °C",
      ground: "70 °C",
      wind: "28 km/h",
      humidity: "8 %",
    });
  });

  it("captions the robot holograms with what they are doing", () => {
    expect(hudReadouts(mission)).toMatchObject({ mule: "Au camp", scout: "Ronde", drone: "Photos canyon" });
  });
});
