import { draw } from "../game/random";
import { type Filter, LAYER_IDS, LAYERS, type LayerId, type Recipe, type Voice, type Wave } from "./recipes";
import type { Soundscape } from "./soundscape";

/** The parts of the Web Audio API the player uses, so that tests can hand it a fake context. */
export interface SoundParam {
  value: number;
  setValueAtTime(value: number, time: number): unknown;
  linearRampToValueAtTime(value: number, time: number): unknown;
  exponentialRampToValueAtTime(value: number, time: number): unknown;
  setTargetAtTime(value: number, time: number, constant: number): unknown;
}

export interface SoundNode {
  connect(destination: SoundNode): unknown;
}

export interface SoundSource extends SoundNode {
  start(when?: number): void;
  stop(when?: number): void;
}

export interface SoundOscillator extends SoundSource {
  type: OscillatorType;
  readonly frequency: SoundParam;
}

export interface SoundBuffer {
  getChannelData(channel: number): Float32Array;
}

export interface SoundBufferSource extends SoundSource {
  buffer: SoundBuffer | null;
  loop: boolean;
}

export interface SoundGain extends SoundNode {
  readonly gain: SoundParam;
}

export interface SoundFilter extends SoundNode {
  type: BiquadFilterType;
  readonly frequency: SoundParam;
  readonly Q: SoundParam;
}

export interface SoundCompressor extends SoundNode {
  readonly threshold: SoundParam;
  readonly knee: SoundParam;
  readonly ratio: SoundParam;
  readonly attack: SoundParam;
  readonly release: SoundParam;
}

export interface SoundContext {
  readonly currentTime: number;
  readonly sampleRate: number;
  readonly state: AudioContextState;
  readonly destination: SoundNode;
  resume(): Promise<void>;
  createOscillator(): SoundOscillator;
  createBufferSource(): SoundBufferSource;
  createBuffer(channels: number, length: number, sampleRate: number): SoundBuffer;
  createGain(): SoundGain;
  createBiquadFilter(): SoundFilter;
  createDynamicsCompressor(): SoundCompressor;
}

/** The browser's audio, or `null` where there is none. */
export function browserContext(): SoundContext | null {
  return typeof AudioContext === "function" ? new AudioContext() : null;
}

/** Plays the soundscape and the cues on a context. */
export interface Player {
  /** Fades the layers, the hush and the dullness towards a soundscape, at an output gain. */
  mix(scape: Soundscape, output: number): void;
  /** Plays a short sound at a share of its level. */
  play(recipe: Recipe, share: number): void;
}

/** Seconds of the time constant of a fade: about a second to settle, never a click. */
export const FADE = 0.3;
/** Seconds of noise in the buffer every noise source loops over. */
const NOISE_SECONDS = 2;
const NOISE_SEED = 7;
/** Seconds ahead a short sound is scheduled, so that its envelope starts clean. */
const LEAD = 0.01;
/** The envelope ends here rather than at zero, which an exponential ramp never reaches. */
const SILENT = 0.0001;
/**
 * The limiter on the master: it squeezes the peaks over the threshold hard, and the trim after it keeps the loudest
 * moment under -3 dBFS.
 */
export const LIMITER = { threshold: -12, knee: 4, ratio: 20, attack: 0.003, release: 0.2 } as const;
export const TRIM = 0.5;

/** White noise from a fixed seed, the same at every start. */
function noiseBuffer(context: SoundContext): SoundBuffer {
  const length = Math.round(context.sampleRate * NOISE_SECONDS);
  const buffer = context.createBuffer(1, length, context.sampleRate);
  const samples = buffer.getChannelData(0);
  let seed = NOISE_SEED;
  for (let index = 0; index < length; index++) {
    const next = draw(seed);
    samples[index] = next.value * 2 - 1;
    seed = next.seed;
  }
  return buffer;
}

function makeFilter(context: SoundContext, filter: Filter): SoundFilter {
  const node = context.createBiquadFilter();
  node.type = filter.type;
  node.frequency.value = filter.frequency;
  node.Q.value = filter.q;
  return node;
}

/** A gain at a starting level. */
function makeGain(context: SoundContext, level: number): SoundGain {
  const node = context.createGain();
  node.gain.value = level;
  return node;
}

/** Moves a parameter smoothly towards a value, only when the value changed. */
function createFader(context: SoundContext) {
  const targets = new Map<SoundParam, number>();
  return (param: SoundParam, value: number): void => {
    if (targets.get(param) === value) {
      return;
    }
    targets.set(param, value);
    param.setTargetAtTime(value, context.currentTime, FADE);
  };
}

interface Built {
  readonly gain: SoundGain;
  readonly filter: SoundFilter;
  /** Oscillators with their pitch at rest. */
  readonly tuned: readonly (readonly [SoundOscillator, number])[];
}

/** Turns recipes into nodes on a context, every layer started silent, through a hush, a low-pass and a limiter. */
export function createPlayer(context: SoundContext): Player {
  const noise = noiseBuffer(context);
  const fade = createFader(context);
  const limiter = context.createDynamicsCompressor();
  for (const [name, value] of Object.entries(LIMITER)) {
    limiter[name as keyof typeof LIMITER].value = value;
  }
  const trim = makeGain(context, TRIM);
  limiter.connect(trim);
  trim.connect(context.destination);
  const output = makeGain(context, 0);
  output.connect(limiter);
  const dull = makeFilter(context, { type: "lowpass", frequency: 18000, q: 0.5 });
  dull.connect(output);
  const hush = makeGain(context, 1);
  hush.connect(dull);

  /** A source of a wave: an oscillator at a pitch, or the looped noise. */
  const source = (wave: Wave, pitch: number): SoundSource => {
    if (wave === "noise") {
      const node = context.createBufferSource();
      node.buffer = noise;
      node.loop = true;
      return node;
    }
    const node = context.createOscillator();
    node.type = wave;
    node.frequency.value = pitch;
    return node;
  };

  const build = (id: LayerId): Built => {
    const layer = LAYERS[id];
    const gain = makeGain(context, 0);
    const filter = makeFilter(context, layer.filter);
    filter.connect(gain);
    gain.connect(hush);
    const tuned: [SoundOscillator, number][] = [];
    for (const { wave, pitch, gain: share } of layer.sources) {
      const node = source(wave, pitch);
      const level = makeGain(context, share);
      node.connect(level);
      level.connect(filter);
      node.start();
      if (wave !== "noise") {
        tuned.push([node as SoundOscillator, pitch]);
      }
    }
    return { gain, filter, tuned };
  };
  const layers = LAYER_IDS.map((id) => [id, build(id)] as const);

  /** One voice of a short sound, from `start` in the time of the context. */
  const voice = (spec: Voice, share: number, start: number, bus: SoundNode): void => {
    const node = source(spec.wave, spec.from);
    const begin = start + spec.at;
    const end = begin + spec.attack + spec.hold + spec.release;
    if (spec.wave !== "noise") {
      const { frequency } = node as SoundOscillator;
      frequency.setValueAtTime(spec.from, begin);
      frequency.exponentialRampToValueAtTime(spec.to, end);
    }
    const envelope = makeGain(context, 0);
    envelope.gain.setValueAtTime(0, begin);
    envelope.gain.linearRampToValueAtTime(spec.gain * share, begin + spec.attack);
    envelope.gain.setValueAtTime(spec.gain * share, begin + spec.attack + spec.hold);
    envelope.gain.exponentialRampToValueAtTime(SILENT, end);
    const filtered = spec.filter ? makeFilter(context, spec.filter) : null;
    node.connect(filtered ?? envelope);
    filtered?.connect(envelope);
    envelope.connect(bus);
    node.start(begin);
    node.stop(end + LEAD);
  };

  return {
    mix(scape, level) {
      fade(output.gain, level);
      fade(hush.gain, scape.duck);
      fade(dull.frequency, scape.dull);
      for (const [id, built] of layers) {
        const { level: presence, pitch, tone } = scape.layers[id];
        fade(built.gain.gain, LAYERS[id].gain * presence);
        fade(built.filter.frequency, LAYERS[id].filter.frequency * tone);
        for (const [oscillator, rest] of built.tuned) {
          fade(oscillator.frequency, rest * pitch);
        }
      }
    },
    play(recipe, share) {
      const start = context.currentTime + LEAD;
      const bus = recipe.unducked ? output : hush;
      for (const spec of recipe.voices) {
        voice(spec, share, start, bus);
      }
    },
  };
}
