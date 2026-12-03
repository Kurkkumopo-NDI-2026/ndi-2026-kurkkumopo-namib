import { Mesh, OrthographicCamera, PlaneGeometry, Scene, ShaderMaterial, type Texture } from "three";

/** A full-view pass that tears a picture apart, as a video signal breaking up. */
export interface GlitchPass {
  readonly scene: Scene;
  readonly camera: OrthographicCamera;
  readonly material: ShaderMaterial;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uPicture;
  uniform float uAmount;
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    // The picture jumps from one broken state to the next instead of sliding.
    float beat = floor(uTime * 45.0);
    vec2 uv = vUv;

    // Horizontal slices of uneven height, some of them thrown sideways.
    float rows = mix(5.0, 36.0, hash(vec2(beat, 1.0)));
    float row = floor(uv.y * rows);
    float thrown = step(0.4, hash(vec2(row * 3.1, beat + 7.0)));
    uv.x += (hash(vec2(row, beat)) - 0.5) * 0.7 * thrown * uAmount;

    // Blocks of the picture replaced by another part of it.
    vec2 block = floor(vUv * vec2(14.0, 8.0));
    float moved = step(1.0 - 0.45 * uAmount, hash(block + beat));
    uv += moved * (vec2(hash(block + beat + 3.0), hash(block + beat + 9.0)) - 0.5) * 0.5;
    uv = fract(uv);

    // Colour channels pulled apart, then crushed to a few levels.
    float split = 0.05 * uAmount;
    vec3 colour = vec3(
      texture2D(uPicture, uv + vec2(split, 0.0)).r,
      texture2D(uPicture, uv).g,
      texture2D(uPicture, uv - vec2(split, 0.0)).b
    );
    colour = mix(colour, floor(colour * 3.0 + 0.5) / 3.0, uAmount);

    // Bright dropout lines.
    float dropout = step(0.93, hash(vec2(floor(vUv.y * 160.0), beat)));
    colour += dropout * uAmount * vec3(0.25, 0.9, 1.0);

    // At the worst of it the signal is lost: coarse digital snow hides the picture.
    float lost = smoothstep(0.7, 1.0, uAmount);
    float snow = hash(floor(vUv * vec2(96.0, 54.0)) + beat);
    colour = mix(colour, vec3(snow * snow) * vec3(0.55, 0.85, 1.0), lost * 0.92);

    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

export function createGlitchPass(picture: Texture): GlitchPass {
  const material = new ShaderMaterial({
    name: "Glitch",
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    depthTest: false,
    uniforms: {
      uPicture: { value: picture },
      uAmount: { value: 0 },
      uTime: { value: 0 },
    },
  });
  const quad = new Mesh(new PlaneGeometry(2, 2), material);
  quad.frustumCulled = false;
  const scene = new Scene();
  scene.add(quad);
  return { scene, camera: new OrthographicCamera(), material };
}

/** Sets how broken the picture is, from 0 (intact) to 1 (signal lost). */
export function setGlitch(pass: GlitchPass, amount: number, seconds: number): void {
  pass.material.uniforms.uAmount.value = amount;
  pass.material.uniforms.uTime.value = seconds;
}
