import { describe, expect, it } from "vitest";
import { applyLook, LOOK_LIMITS } from "./look";

const CENTER = { yaw: 0, pitch: 0 };

describe("applyLook", () => {
  it("turns right and down when the pointer moves right and down", () => {
    const look = applyLook(CENTER, 100, 50);
    expect(look.yaw).toBeLessThan(0);
    expect(look.pitch).toBeLessThan(0);
  });

  it("clamps the yaw on both sides", () => {
    expect(applyLook(CENTER, -100000, 0).yaw).toBe(LOOK_LIMITS.yaw);
    expect(applyLook(CENTER, 100000, 0).yaw).toBe(-LOOK_LIMITS.yaw);
  });

  it("looks further down, to the switchboard, than up", () => {
    expect(applyLook(CENTER, 0, -100000).pitch).toBe(LOOK_LIMITS.up);
    expect(applyLook(CENTER, 0, 100000).pitch).toBe(-LOOK_LIMITS.down);
    expect(LOOK_LIMITS.down).toBeGreaterThan(LOOK_LIMITS.up);
  });

  it("does not mutate the previous look", () => {
    applyLook(CENTER, 10, 10);
    expect(CENTER).toEqual({ yaw: 0, pitch: 0 });
  });
});
