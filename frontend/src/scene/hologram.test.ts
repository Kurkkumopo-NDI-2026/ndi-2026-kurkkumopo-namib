import { Box3, LineSegments, Mesh, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { buildHolograms, HOLOGRAM_MODELS, hologramViewport, spinHolograms } from "./hologram";
import { fakeModels } from "./testModels";

describe("buildHolograms", () => {
  it("shows the mule, the scout and the drone side by side", () => {
    const { robots } = buildHolograms(fakeModels());
    expect(robots.map((robot) => robot.name)).toEqual([
      "Hologram_mule-qrx16",
      "Hologram_scout-ch2019",
      "Hologram_drone",
    ]);
    expect(robots[0].position.x).toBeLessThan(robots[1].position.x);
    expect(robots[1].position.x).toBeCloseTo(0);
    expect(robots[2].position.x).toBeCloseTo(-robots[0].position.x);
  });

  it("fits every robot inside its slot whatever its size", () => {
    const models = fakeModels();
    models.get("drone")?.scale.setScalar(40);
    for (const robot of buildHolograms(models).robots) {
      const size = new Box3().setFromObject(robot).getSize(new Vector3());
      expect(Math.max(size.x, size.y, size.z)).toBeCloseTo(0.78);
    }
  });

  it("draws the robots as translucent volumes with bright edges", () => {
    const { robots } = buildHolograms(fakeModels());
    const meshes: Mesh[] = [];
    robots[0].traverse((node) => {
      if (node instanceof Mesh) {
        meshes.push(node);
      }
    });
    expect(meshes.length).toBeGreaterThan(0);
    for (const mesh of meshes) {
      expect(mesh.material).toMatchObject({ transparent: true });
      expect(mesh.children[0]).toBeInstanceOf(LineSegments);
    }
  });

  it("does not alter the loaded models", () => {
    const models = fakeModels();
    buildHolograms(models);
    const body = models.get("drone")?.getObjectByName("drone_Body") as Mesh;
    expect(body.material).toMatchObject({ transparent: false });
  });

  it("frames the whole row", () => {
    const { camera } = buildHolograms(fakeModels());
    expect(camera.right - camera.left).toBeCloseTo(HOLOGRAM_MODELS.length * 1.1);
  });
});

describe("spinHolograms", () => {
  it("turns each robot on itself, out of step with its neighbours", () => {
    const holograms = buildHolograms(fakeModels());
    spinHolograms(holograms, 2);
    const turns = holograms.robots.map((robot) => robot.rotation.y);
    expect(turns[0]).toBeCloseTo(1.4);
    expect(new Set(turns).size).toBe(3);
  });

  it("drops a frame now and then, like an unstable projection", () => {
    const holograms = buildHolograms(fakeModels());
    let hidden = 0;
    for (let frame = 0; frame < 2000; frame += 1) {
      spinHolograms(holograms, frame / 60);
      hidden += holograms.robots[0].visible ? 0 : 1;
    }
    expect(hidden).toBeGreaterThan(0);
    expect(hidden).toBeLessThan(200);
  });
});

describe("hologramViewport", () => {
  it("sits in the top left corner", () => {
    expect(hologramViewport(900)).toEqual({ x: 24, y: 760, width: 348, height: 116 });
  });
});
