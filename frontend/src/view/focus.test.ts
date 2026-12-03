import { describe, expect, it } from "vitest";
import { glitchAmount, isSettled, moveFocus, SEATED, shownTarget } from "./focus";

const toDrone = moveFocus(SEATED, "Screen_Drone", 10);

describe("moveFocus", () => {
  it("starts seated, with a clear view", () => {
    expect(shownTarget(SEATED, 0)).toBeNull();
    expect(glitchAmount(SEATED, 0)).toBe(0);
    expect(isSettled(SEATED, 0)).toBe(true);
  });

  it("starts a move towards the chosen monitor", () => {
    expect(toDrone).toEqual({ from: null, to: "Screen_Drone", since: 10 });
  });

  it("ignores a new move while the picture is still broken", () => {
    expect(moveFocus(toDrone, "Screen_Minitel", 10.1)).toBe(toDrone);
    expect(moveFocus(toDrone, null, 10.29)).toBe(toDrone);
  });

  it("ignores a move to where the view already is", () => {
    expect(moveFocus(toDrone, "Screen_Drone", 20)).toBe(toDrone);
    expect(moveFocus(SEATED, null, 5)).toBe(SEATED);
  });

  it("comes back to the seat from a monitor", () => {
    expect(moveFocus(toDrone, null, 20)).toEqual({ from: "Screen_Drone", to: null, since: 20 });
  });
});

describe("shownTarget", () => {
  it("keeps the old view until the glitch is at its worst, then shows the new one", () => {
    expect(shownTarget(toDrone, 10.11)).toBeNull();
    expect(shownTarget(toDrone, 10.13)).toBe("Screen_Drone");
    expect(shownTarget(toDrone, 99)).toBe("Screen_Drone");
  });
});

describe("glitchAmount", () => {
  it("breaks up, hides the change of view, then settles", () => {
    expect(glitchAmount(toDrone, 10)).toBe(0);
    expect(glitchAmount(toDrone, 10.06)).toBeCloseTo(0.5);
    expect(glitchAmount(toDrone, 10.12)).toBeCloseTo(1);
    expect(glitchAmount(toDrone, 10.21)).toBeCloseTo(0.5);
    expect(glitchAmount(toDrone, 10.31)).toBe(0);
  });

  it("is over in less than a third of a second", () => {
    expect(isSettled(toDrone, 10.33)).toBe(true);
  });

  it("is clear before the move and long after", () => {
    expect(glitchAmount(toDrone, 9)).toBe(0);
    expect(glitchAmount(toDrone, 60)).toBe(0);
  });

  it("never leaves the 0 to 1 range", () => {
    for (let now = 9.9; now < 10.5; now += 0.003) {
      expect(glitchAmount(toDrone, now)).toBeGreaterThanOrEqual(0);
      expect(glitchAmount(toDrone, now)).toBeLessThanOrEqual(1);
    }
  });
});

describe("isSettled", () => {
  it("is false during the move and true once the picture has settled", () => {
    expect(isSettled(toDrone, 10.29)).toBe(false);
    expect(isSettled(toDrone, 10.31)).toBe(true);
  });
});
