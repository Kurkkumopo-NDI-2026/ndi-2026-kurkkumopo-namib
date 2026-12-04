import { Texture } from "three";
import { describe, expect, it } from "vitest";
import {
  createCrtMaterial,
  DRONE_FEED,
  interferenceBurst,
  nextVision,
  showStatic,
  showVision,
  switchStatic,
  TOOL_SCREEN,
  updateCrt,
  visionLook,
} from "./crt";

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

describe("vision modes", () => {
  it("cycle from day to night to thermal, then back to day", () => {
    expect(nextVision("JOUR")).toBe("NUIT");
    expect(nextVision("NUIT")).toBe("INFRAROUGE");
    expect(nextVision("INFRAROUGE")).toBe("JOUR");
  });

  it("make the day picture readable: lightly graded, little noise, brighter as the light is low", () => {
    const noon = visionLook("JOUR", 1);
    const dawn = visionLook("JOUR", 0.1);
    expect(noon.mode).toBe(1);
    expect(noon.grade).toBeLessThan(DRONE_FEED.grade / 2);
    expect(noon.interference).toBeLessThan(DRONE_FEED.interference / 2);
    expect(dawn.gain).toBeGreaterThan(noon.gain);
  });

  it("amplify the night picture hard, with more grain than by day", () => {
    const night = visionLook("NUIT", 0);
    expect(night.mode).toBe(2);
    expect(night.gain).toBeGreaterThan(2);
    expect(night.grain).toBeGreaterThan(visionLook("JOUR", 0).grain * 4);
    expect(visionLook("NUIT", 1).gain).toBeLessThan(night.gain);
  });

  it("read the heat in the thermal picture as it is, without grading", () => {
    expect(visionLook("INFRAROUGE", 0.5)).toMatchObject({ mode: 3, gain: 1, grade: 0 });
  });

  it("are set on the screen, the other screens showing their picture as drawn", () => {
    const material = createCrtMaterial(new Texture(), DRONE_FEED);
    expect(createCrtMaterial(new Texture(), TOOL_SCREEN).uniforms.uVision.value).toBe(0);
    showVision(material, visionLook("NUIT", 0));
    const { uVision, uGain, uGrade, uInterference, uGrain } = material.uniforms;
    expect([uVision.value, uGain.value, uGrade.value, uInterference.value, uGrain.value]).toEqual([2, 2.2, 0, 0.55, 0.16]);
  });
});
