export interface Look {
  readonly yaw: number;
  readonly pitch: number;
}

/**
 * How far the seated player can turn the head, in radians: to each side, up to the top row of screens,
 * and further down, to the switchboard on the desk.
 */
export const LOOK_LIMITS = { yaw: 1.05, up: 0.5, down: 0.9 } as const;

const SENSITIVITY = 0.0022;

function clamp(value: number, low: number, high: number): number {
  return Math.min(high, Math.max(low, value));
}

/** Turns the head by a pointer movement in pixels. The seat never moves. */
export function applyLook(look: Look, dx: number, dy: number): Look {
  return {
    yaw: clamp(look.yaw - dx * SENSITIVITY, -LOOK_LIMITS.yaw, LOOK_LIMITS.yaw),
    pitch: clamp(look.pitch - dy * SENSITIVITY, -LOOK_LIMITS.down, LOOK_LIMITS.up),
  };
}
