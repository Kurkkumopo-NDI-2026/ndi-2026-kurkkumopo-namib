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

/**
 * Radians per pixel of mouse movement while the survey drone is piloted from its camera: across, the drone turns,
 * a full turn for 2500 pixels, about two widths of a mouse pad; up and down, its camera tilts.
 */
export const DRONE_SENSITIVITY = 0.0025;

/** Tilt of the camera of a drone below the horizon, in radians: straight ahead, at rest in flight, straight down. */
export const GIMBAL = { ahead: 0, home: (35 * Math.PI) / 180, down: Math.PI / 2 } as const;

/** The turn of the survey drone for a pointer movement across, in pixels: right turns right. */
export function droneYaw(dx: number): number {
  return dx * DRONE_SENSITIVITY;
}

/** Tilts the camera of the drone by a pointer movement up and down, in pixels: down looks further down. */
export function tiltGimbal(tilt: number, dy: number): number {
  return clamp(tilt + dy * DRONE_SENSITIVITY, GIMBAL.ahead, GIMBAL.down);
}
