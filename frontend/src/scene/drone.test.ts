import { PerspectiveCamera, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { flyDrone } from "./drone";

function droneAt(seconds: number): PerspectiveCamera {
  const camera = new PerspectiveCamera();
  flyDrone(camera, seconds);
  return camera;
}

describe("flyDrone", () => {
  it("stays high above the camp, at a constant distance", () => {
    for (const seconds of [0, 12, 77, 300]) {
      const { x, y, z } = droneAt(seconds).position;
      expect(Math.hypot(x, z)).toBeCloseTo(36);
      expect(y).toBeGreaterThan(29);
      expect(y).toBeLessThan(31);
    }
  });

  it("circles around the camp over time", () => {
    expect(droneAt(0).position.distanceTo(droneAt(20).position)).toBeGreaterThan(15);
  });

  it("keeps the camp in the middle of the picture", () => {
    const camera = droneAt(40);
    const forward = camera.getWorldDirection(new Vector3());
    const toCamp = new Vector3(0, 1, 0).sub(camera.position).normalize();
    expect(forward.dot(toCamp)).toBeGreaterThan(0.999);
  });
});
