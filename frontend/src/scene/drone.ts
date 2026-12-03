import { type PerspectiveCamera } from "three";

const ORBIT_RADIUS = 36;
const ORBIT_SPEED = 0.05;
const ALTITUDE = 30;

/** Flies the camera drone in a slow circle above the camp, never perfectly steady. */
export function flyDrone(camera: PerspectiveCamera, seconds: number): void {
  const angle = 0.9 + seconds * ORBIT_SPEED;
  camera.position.set(
    Math.cos(angle) * ORBIT_RADIUS,
    ALTITUDE + Math.sin(seconds * 0.7) * 0.6,
    Math.sin(angle) * ORBIT_RADIUS,
  );
  camera.lookAt(Math.sin(seconds * 0.31) * 1.5, 1, Math.cos(seconds * 0.23) * 1.5);
}
