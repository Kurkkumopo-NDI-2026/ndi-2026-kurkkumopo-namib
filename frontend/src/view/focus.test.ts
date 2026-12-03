import { describe, expect, it } from "vitest";
import { fogAmount, isSettled, moveFocus, SEATED, shownTarget } from "./focus";

const toDrone = moveFocus(SEATED, "Screen_Drone", 10);

describe("moveFocus", () => {
  it("starts seated, with a clear view", () => {
    expect(shownTarget(SEATED, 0)).toBeNull();
    expect(fogAmount(SEATED, 0)).toBe(0);
    expect(isSettled(SEATED, 0)).toBe(true);
  });

  it("starts a move towards the chosen monitor", () => {
    expect(toDrone).toEqual({ from: null, to: "Screen_Drone", since: 10 });
  });

  it("ignores a new move while the fog is still up", () => {
    expect(moveFocus(toDrone, "Screen_Minitel", 10.5)).toBe(toDrone);
    expect(moveFocus(toDrone, null, 10.9)).toBe(toDrone);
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
  it("keeps the old view until the fog is thickest, then shows the new one", () => {
    expect(shownTarget(toDrone, 10.39)).toBeNull();
    expect(shownTarget(toDrone, 10.4)).toBe("Screen_Drone");
    expect(shownTarget(toDrone, 99)).toBe("Screen_Drone");
  });
});

describe("fogAmount", () => {
  it("closes in, hides the change of view, then clears", () => {
    expect(fogAmount(toDrone, 10)).toBe(0);
    expect(fogAmount(toDrone, 10.2)).toBeCloseTo(0.5);
    expect(fogAmount(toDrone, 10.4)).toBeCloseTo(1);
    expect(fogAmount(toDrone, 10.7)).toBeCloseTo(0.5);
    expect(fogAmount(toDrone, 11)).toBe(0);
  });

  it("is clear before the move and long after", () => {
    expect(fogAmount(toDrone, 9)).toBe(0);
    expect(fogAmount(toDrone, 60)).toBe(0);
  });

  it("never leaves the 0 to 1 range", () => {
    for (let now = 9.5; now < 11.5; now += 0.013) {
      expect(fogAmount(toDrone, now)).toBeGreaterThanOrEqual(0);
      expect(fogAmount(toDrone, now)).toBeLessThanOrEqual(1);
    }
  });
});

describe("isSettled", () => {
  it("is false during the move and true once the fog has cleared", () => {
    expect(isSettled(toDrone, 10.99)).toBe(false);
    expect(isSettled(toDrone, 11)).toBe(true);
  });
});
