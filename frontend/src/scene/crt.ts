import { Color, ShaderMaterial, type Texture } from "three";

export interface CrtLook {
  /** Colour the picture is graded towards. */
  readonly tint: number;
  /** 0 keeps the picture colours, 1 grades it fully to the tint. */
  readonly grade: number;
  /** Strength of signal interference: tearing, colour split, snow. */
  readonly interference: number;
}

/** Aerial drone feed: cold tactical grade with heavy interference. */
export const DRONE_FEED: CrtLook = { tint: 0x6fb6ff, grade: 0.78, interference: 1 };

/** Tool monitors: the picture as drawn, with a faint tube shimmer. */
export const TOOL_SCREEN: CrtLook = { tint: 0xffffff, grade: 0, interference: 0.12 };

const BURST_PERIOD = 6.5;
const BURST_LENGTH = 0.45;

/** Signal loss over time, from 0 (clean) to 1 (worst), in short bursts. */
export function interferenceBurst(seconds: number): number {
  const phase = ((seconds % BURST_PERIOD) + BURST_PERIOD) % BURST_PERIOD;
  if (phase >= BURST_LENGTH) {
    return 0;
  }
  return Math.sin((phase / BURST_LENGTH) * Math.PI);
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uTint;
  uniform float uGrade;
  uniform float uInterference;
  uniform float uBurst;
  uniform float uTime;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  void main() {
    vec2 uv = vUv;
    float band = step(0.9, hash(vec2(floor(uv.y * 28.0), floor(uTime * 14.0))));
    float tear = (hash(vec2(uTime, floor(uv.y * 28.0))) - 0.5) * band;
    uv.x += tear * uInterference * (0.006 + uBurst * 0.09);

    float split = uInterference * (0.0018 + uBurst * 0.014);
    vec3 colour = vec3(
      texture2D(uMap, uv + vec2(split, 0.0)).r,
      texture2D(uMap, uv).g,
      texture2D(uMap, uv - vec2(split, 0.0)).b
    );

    float luma = dot(colour, vec3(0.299, 0.587, 0.114));
    colour = mix(colour, luma * uTint * 1.35, uGrade);

    colour *= 0.8 + 0.2 * sin(vUv.y * 620.0);
    colour += 0.05 * smoothstep(0.07, 0.0, abs(fract(vUv.y + uTime * 0.11) - 0.5));
    colour += (hash(vUv * vec2(640.0, 360.0) + uTime) - 0.5) * (0.05 + uInterference * (0.06 + uBurst * 0.5));

    vec2 centre = vUv - 0.5;
    colour *= 1.0 - dot(centre, centre) * 1.1;
    colour *= 0.97 + 0.03 * sin(uTime * 42.0);

    gl_FragColor = vec4(colour, 1.0);
    #include <colorspace_fragment>
  }
`;

/** A cathode-ray screen showing a picture, with scanlines, snow and tearing. */
export function createCrtMaterial(picture: Texture, look: CrtLook): ShaderMaterial {
  return new ShaderMaterial({
    name: "Crt",
    vertexShader: VERTEX,
    fragmentShader: FRAGMENT,
    uniforms: {
      uMap: { value: picture },
      uTint: { value: new Color(look.tint) },
      uGrade: { value: look.grade },
      uInterference: { value: look.interference },
      uBurst: { value: 0 },
      uTime: { value: 0 },
    },
  });
}

export function updateCrt(material: ShaderMaterial, seconds: number): void {
  material.uniforms.uTime.value = seconds;
  material.uniforms.uBurst.value = interferenceBurst(seconds);
}
