import { describe, expect, it } from "vitest";
import { applyLook, DRONE_SENSITIVITY, droneYaw, GIMBAL, LOOK_LIMITS, tiltGimbal } from "./look";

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

describe("droneYaw", () => {
  it("turns the drone right for a move to the right, in proportion, a full turn for 2500 pixels", () => {
    expect(droneYaw(100)).toBeCloseTo(0.25);
    expect(droneYaw(-100)).toBeCloseTo(-0.25);
    expect(droneYaw(2 * Math.PI / DRONE_SENSITIVITY)).toBeCloseTo(2 * Math.PI);
  });
});

describe("tiltGimbal", () => {
  it("looks further down as the pointer moves down, between straight ahead and straight down", () => {
    expect(tiltGimbal(GIMBAL.home, 100)).toBeCloseTo(GIMBAL.home + 0.25);
    expect(tiltGimbal(GIMBAL.home, -100)).toBeCloseTo(GIMBAL.home - 0.25);
    expect(tiltGimbal(GIMBAL.home, 100000)).toBe(GIMBAL.down);
    expect(tiltGimbal(GIMBAL.home, -100000)).toBe(GIMBAL.ahead);
  });
});
