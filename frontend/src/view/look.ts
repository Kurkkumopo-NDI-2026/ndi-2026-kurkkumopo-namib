export interface Look {
  readonly yaw: number;
  readonly pitch: number;
}

/** How far the seated player can turn the head, in radians. */
export const LOOK_LIMITS = { yaw: 1.15, pitch: 0.5 } as const;

const SENSITIVITY = 0.0022;

function clamp(value: number, limit: number): number {
  return Math.min(limit, Math.max(-limit, value));
}

/** Turns the head by a pointer movement in pixels. The seat never moves. */
export function applyLook(look: Look, dx: number, dy: number): Look {
  return {
    yaw: clamp(look.yaw - dx * SENSITIVITY, LOOK_LIMITS.yaw),
    pitch: clamp(look.pitch - dy * SENSITIVITY, LOOK_LIMITS.pitch),
  };
}
