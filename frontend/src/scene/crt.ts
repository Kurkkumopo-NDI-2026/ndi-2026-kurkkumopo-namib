import { Color, ShaderMaterial, type Texture } from "three";

export interface CrtLook {
  /** Colour the picture is graded towards. */
  readonly tint: number;
  /** 0 keeps the picture colours, 1 grades it fully to the tint. */
  readonly grade: number;
  /** Strength of signal interference: tearing, colour split, snow. */
  readonly interference: number;
  /** Draws a targeting overlay on top of the picture: frame corners, centre cross, grid. */
  readonly overlay: boolean;
}

/** Aerial drone feed: cold tactical grade with heavy interference. */
export const DRONE_FEED: CrtLook = { tint: 0x4f9dff, grade: 0.86, interference: 1, overlay: true };

/** Tool monitors: the picture as drawn, with a faint tube shimmer. */
export const TOOL_SCREEN: CrtLook = { tint: 0xffffff, grade: 0, interference: 0.12, overlay: false };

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

/** Film grain of every screen, before the vision mode of the drone feed changes it. */
const GRAIN = 0.05;

/** The vision modes of the drone feed, cycled by V: plain day, light amplification, thermal. */
export const VISIONS = ["JOUR", "NUIT", "INFRAROUGE"] as const;
export type Vision = (typeof VISIONS)[number];

export function nextVision(vision: Vision): Vision {
  return VISIONS[(VISIONS.indexOf(vision) + 1) % VISIONS.length];
}

/** How the feed shader renders a vision mode. */
export interface VisionLook {
  /** 1 day, 2 night, 3 thermal; 0, the default of every screen, shows the picture as drawn. */
  readonly mode: number;
  /** Brightness the picture is multiplied by. */
  readonly gain: number;
  readonly grade: number;
  readonly interference: number;
  readonly grain: number;
}

/**
 * The look of a vision mode with the share of the full sun over the camp, from 0 to 1. By day the picture is
 * barely graded, little disturbed, and brightened as the light is low; at night it is amplified hard, with grain;
 * the thermal picture reads the heat written in the brightness of the scene.
 */
export function visionLook(vision: Vision, sunlight: number): VisionLook {
  if (vision === "JOUR") {
    return { mode: 1, gain: 1.1 + 0.7 * (1 - sunlight), grade: 0.22, interference: 0.3, grain: 0.02 };
  }
  if (vision === "NUIT") {
    return { mode: 2, gain: 2.2 - 1.2 * sunlight, grade: 0, interference: 0.55, grain: 0.16 };
  }
  return { mode: 3, gain: 1, grade: 0, interference: 0.25, grain: 0.04 };
}

/** Sets the vision mode of the drone feed. */
export function showVision(material: ShaderMaterial, look: VisionLook): void {
  const { uniforms } = material;
  uniforms.uVision.value = look.mode;
  uniforms.uGain.value = look.gain;
  uniforms.uGrade.value = look.grade;
  uniforms.uInterference.value = look.interference;
  uniforms.uGrain.value = look.grain;
}

/** Real seconds of static a switch of camera shows, as a real video switch would. */
const SWITCH_SECONDS = 0.35;

/** The static over the picture some real seconds after a switch of camera: full at once, gone after a moment. */
export function switchStatic(since: number): number {
  return since >= 0 && since < SWITCH_SECONDS ? 1 - since / SWITCH_SECONDS : 0;
}

const VERTEX = /* glsl */ `
  varying vec2 vUv;
  void main() {
    vUv = vec2(uv.x, 1.0 - uv.y);
    gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
  }
`;

const FRAGMENT = /* glsl */ `
  uniform sampler2D uMap;
  uniform vec3 uTint;
  uniform float uGrade;
  uniform float uInterference;
  uniform float uOverlay;
  uniform float uBurst;
  uniform float uTime;
  uniform float uStatic;
  uniform float uVision;
  uniform float uGain;
  uniform float uGrain;
  varying vec2 vUv;

  float hash(vec2 p) {
    return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453);
  }

  float line(float value, float width) {
    return smoothstep(width, 0.0, abs(value));
  }

  /** Frame corners, centre cross and a faint grid, as on a targeting camera. */
  float overlay(vec2 uv) {
    vec2 edge = abs(uv - 0.5);
    float corner = step(0.36, edge.x) * step(0.33, edge.y) * step(edge.x, 0.46) * step(edge.y, 0.44);
    float frame = corner * max(line(edge.x - 0.46, 0.003), line(edge.y - 0.44, 0.005));
    float cross = step(edge.x, 0.035) * line(edge.y, 0.004) + step(edge.y, 0.06) * line(edge.x, 0.0025);
    vec2 cell = abs(fract(uv * vec2(8.0, 4.5)) - 0.5);
    float grid = max(line(cell.x - 0.5, 0.01), line(cell.y - 0.5, 0.012)) * 0.12;
    return frame + cross + grid;
  }

  float lumaOf(vec3 colour) {
    return dot(colour, vec3(0.299, 0.587, 0.114));
  }

  /** Thermal palette: cold dark blue, purple, red, orange, then hot white-yellow. */
  vec3 thermal(float heat) {
    vec3 cold = vec3(0.02, 0.03, 0.2);
    vec3 cool = vec3(0.45, 0.05, 0.6);
    vec3 warm = vec3(0.95, 0.25, 0.05);
    vec3 hot = vec3(1.0, 0.75, 0.1);
    vec3 white = vec3(1.0, 1.0, 0.85);
    float h = clamp(heat, 0.0, 1.0) * 4.0;
    vec3 colour = mix(cold, cool, clamp(h, 0.0, 1.0));
    colour = mix(colour, warm, clamp(h - 1.0, 0.0, 1.0));
    colour = mix(colour, hot, clamp(h - 2.0, 0.0, 1.0));
    return mix(colour, white, clamp(h - 3.0, 0.0, 1.0));
  }

  /** Light amplification: strong gain on a green phosphor, bright spots blooming over their neighbours. */
  vec3 amplified(vec2 uv, float luma) {
    float glow = 0.0;
    for (int i = 0; i < 8; i++) {
      float angle = float(i) * 0.785;
      vec2 offset = vec2(cos(angle), sin(angle)) * 0.008;
      glow += max(0.0, lumaOf(texture2D(uMap, uv + offset).rgb) * uGain - 0.85);
    }
    float light = luma * uGain + glow * 0.2;
    return vec3(0.2, 1.0, 0.35) * light;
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

    if (uVision > 0.5 && uVision < 1.5) {
      colour = clamp((colour * uGain - 0.45) * 1.3 + 0.5, 0.0, 1.0);
    }
    float luma = lumaOf(colour);
    if (uVision > 2.5) {
      colour = thermal(luma * uGain);
    } else if (uVision > 1.5) {
      colour = amplified(uv, luma);
    }
    vec3 graded = mix(vec3(0.0, 0.02, 0.06), uTint * 1.5, smoothstep(0.05, 0.85, luma));
    colour = mix(colour, graded, uGrade);
    colour += overlay(vUv) * uOverlay * uTint;

    colour *= 0.87 + 0.13 * sin(vUv.y * 440.0);
    colour += 0.05 * smoothstep(0.07, 0.0, abs(fract(vUv.y + uTime * 0.11) - 0.5));
    colour += (hash(vUv * vec2(640.0, 360.0) + uTime) - 0.5) * (uGrain + uInterference * (0.06 + uBurst * 0.5));

    float snow = hash(floor(vUv * vec2(320.0, 240.0)) + fract(uTime * 7.0));
    colour = mix(colour, vec3(snow), uStatic);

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
      uOverlay: { value: look.overlay ? 1 : 0 },
      uBurst: { value: 0 },
      uTime: { value: 0 },
      uStatic: { value: 0 },
      uVision: { value: 0 },
      uGain: { value: 1 },
      uGrain: { value: GRAIN },
    },
  });
}

export function updateCrt(material: ShaderMaterial, seconds: number): void {
  material.uniforms.uTime.value = seconds;
  material.uniforms.uBurst.value = interferenceBurst(seconds);
}

/** Covers the picture with static, from 0 (none) to 1 (nothing but static). */
export function showStatic(material: ShaderMaterial, amount: number): void {
  material.uniforms.uStatic.value = amount;
}
