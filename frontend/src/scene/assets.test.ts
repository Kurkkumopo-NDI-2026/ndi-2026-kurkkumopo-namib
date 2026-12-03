import { describe, expect, it } from "vitest";
import { CAMP_LAYOUT, groundPosition, MODEL_NAMES, modelUrl } from "./assets";
import { heightAt } from "./terrain";

describe("model manifest", () => {
  it("lists every model once", () => {
    expect(new Set(MODEL_NAMES).size).toBe(MODEL_NAMES.length);
  });

  it("builds the url of a model under the public folder", () => {
    expect(modelUrl("mule-qrx16")).toBe("/models/mule-qrx16.glb");
  });

  it("only places known models", () => {
    for (const placement of CAMP_LAYOUT) {
      expect(MODEL_NAMES).toContain(placement.model);
    }
  });

  it("keeps the cockpit and the camera drone out of the outdoor layout", () => {
    const placed = CAMP_LAYOUT.map((placement) => placement.model);
    expect(placed).not.toContain("cockpit");
    expect(placed).not.toContain("drone");
  });
});

describe("groundPosition", () => {
  it("stands camp equipment on flat sand", () => {
    expect(groundPosition({ model: "helipad", x: 14, z: 5, turn: 0 })).toEqual([14, 0, 5]);
  });

  it("follows the dunes outside the camp", () => {
    const [x, y, z] = groundPosition({ model: "rock-a", x: 60, z: 60, turn: 0 });
    expect([x, z]).toEqual([60, 60]);
    expect(y).toBe(heightAt(60, 60));
    expect(y).not.toBe(0);
  });
});
