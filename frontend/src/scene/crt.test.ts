import { Texture } from "three";
import { describe, expect, it } from "vitest";
import { createCrtMaterial, DRONE_FEED, interferenceBurst, showStatic, switchStatic, TOOL_SCREEN, updateCrt } from "./crt";

describe("interferenceBurst", () => {
  it("is clean most of the time", () => {
    expect(interferenceBurst(1)).toBe(0);
    expect(interferenceBurst(5)).toBe(0);
  });

  it("peaks in the middle of a burst", () => {
    expect(interferenceBurst(0.225)).toBeCloseTo(1);
    expect(interferenceBurst(6.5 + 0.225)).toBeCloseTo(1);
  });

  it("stays between 0 and 1, also before time zero", () => {
    for (let t = -10; t < 20; t += 0.07) {
      expect(interferenceBurst(t)).toBeGreaterThanOrEqual(0);
      expect(interferenceBurst(t)).toBeLessThanOrEqual(1);
    }
  });
});

describe("createCrtMaterial", () => {
  it("shows the given picture", () => {
    const picture = new Texture();
    expect(createCrtMaterial(picture, TOOL_SCREEN).uniforms.uMap.value).toBe(picture);
  });

  it("grades the drone feed blue with strong interference", () => {
    const { uniforms } = createCrtMaterial(new Texture(), DRONE_FEED);
    expect(uniforms.uTint.value.b).toBeGreaterThan(uniforms.uTint.value.r);
    expect(uniforms.uGrade.value).toBeGreaterThan(0.5);
    expect(uniforms.uInterference.value).toBe(1);
  });

  it("leaves tool screens in their own colours", () => {
    expect(createCrtMaterial(new Texture(), TOOL_SCREEN).uniforms.uGrade.value).toBe(0);
  });

  it("draws the targeting overlay on the drone feed only", () => {
    expect(createCrtMaterial(new Texture(), DRONE_FEED).uniforms.uOverlay.value).toBe(1);
    expect(createCrtMaterial(new Texture(), TOOL_SCREEN).uniforms.uOverlay.value).toBe(0);
  });
});

describe("updateCrt", () => {
  it("advances the clock and the burst of the screen", () => {
    const material = createCrtMaterial(new Texture(), DRONE_FEED);
    updateCrt(material, 0.225);
    expect(material.uniforms.uTime.value).toBe(0.225);
    expect(material.uniforms.uBurst.value).toBeCloseTo(1);
  });
});

describe("switchStatic", () => {
  it("fills the picture with static at a switch of camera, then fades it out within a moment", () => {
    expect(switchStatic(0)).toBe(1);
    expect(switchStatic(0.175)).toBeCloseTo(0.5);
    expect(switchStatic(0.35)).toBe(0);
    expect(switchStatic(Infinity)).toBe(0);
    expect(switchStatic(-1)).toBe(0);
  });

  it("is shown on the screen", () => {
    const material = createCrtMaterial(new Texture(), DRONE_FEED);
    expect(material.uniforms.uStatic.value).toBe(0);
    showStatic(material, 0.4);
    expect(material.uniforms.uStatic.value).toBe(0.4);
  });
});
