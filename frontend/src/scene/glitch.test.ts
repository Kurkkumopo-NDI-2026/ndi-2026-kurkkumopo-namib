import { type Mesh, Texture } from "three";
import { describe, expect, it } from "vitest";
import { createGlitchPass, setGlitch } from "./glitch";

describe("createGlitchPass", () => {
  it("covers the whole view with the given picture", () => {
    const picture = new Texture();
    const pass = createGlitchPass(picture);
    const quad = pass.scene.children[0] as Mesh;
    expect(quad.material).toBe(pass.material);
    expect(quad.frustumCulled).toBe(false);
    expect(pass.material.uniforms.uPicture.value).toBe(picture);
  });

  it("starts with an intact picture", () => {
    expect(createGlitchPass(new Texture()).material.uniforms.uAmount.value).toBe(0);
  });
});

describe("setGlitch", () => {
  it("sets how broken the picture is, and when", () => {
    const pass = createGlitchPass(new Texture());
    setGlitch(pass, 0.8, 12.5);
    expect(pass.material.uniforms.uAmount.value).toBe(0.8);
    expect(pass.material.uniforms.uTime.value).toBe(12.5);
  });
});
