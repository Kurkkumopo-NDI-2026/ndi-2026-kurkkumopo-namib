import type { SoundBuffer, SoundContext, SoundNode, SoundParam } from "./player";

/** A parameter that keeps its calls. */
export interface FakeParam extends SoundParam {
  readonly calls: string[];
}

/** A node of the fake context: what it is, what it connects to, and its parameters. */
export interface FakeNode extends SoundNode {
  readonly kind: string;
  readonly outputs: FakeNode[];
  readonly params: Record<string, FakeParam>;
  started: number | null;
  stopped: number | null;
  type?: string;
  buffer?: SoundBuffer | null;
  loop?: boolean;
}

function fakeParam(name: string): FakeParam {
  const calls: string[] = [];
  const param: FakeParam = {
    value: 0,
    calls,
    setValueAtTime: (value, time) => calls.push(`${name} set ${value} at ${time}`),
    linearRampToValueAtTime: (value, time) => calls.push(`${name} line ${value} at ${time}`),
    exponentialRampToValueAtTime: (value, time) => calls.push(`${name} curve ${value} at ${time}`),
    setTargetAtTime: (value, time) => calls.push(`${name} fade ${value} at ${time}`),
  };
  return param;
}

/** A context of the Web Audio API made of plain objects, for tests. */
export function fakeContext(state: AudioContextState = "running") {
  const nodes: FakeNode[] = [];
  const node = (kind: string, ...names: string[]) => {
    const made: FakeNode = {
      kind,
      outputs: [],
      params: Object.fromEntries(names.map((name) => [name, fakeParam(name)])),
      started: null,
      stopped: null,
      connect(destination) {
        made.outputs.push(destination as FakeNode);
      },
    };
    Object.assign(made, made.params, {
      start: (when = 0) => {
        made.started = when;
      },
      stop: (when: number) => {
        made.stopped = when;
      },
    });
    nodes.push(made);
    return made as never;
  };
  const resumes: string[] = [];
  const context = {
    currentTime: 0,
    sampleRate: 100,
    state,
    destination: node("destination"),
    resume: () => {
      resumes.push("resume");
      return Promise.resolve();
    },
    createOscillator: () => node("oscillator", "frequency"),
    createBufferSource: () => node("buffer"),
    createBuffer: (_channels: number, length: number): SoundBuffer => {
      const samples = new Float32Array(length);
      return { getChannelData: () => samples };
    },
    createGain: () => node("gain", "gain"),
    createBiquadFilter: () => node("filter", "frequency", "Q"),
    createDynamicsCompressor: () => node("compressor", "threshold", "knee", "ratio", "attack", "release"),
  } satisfies SoundContext & { resume: () => Promise<void> };
  return { context: context as SoundContext & { currentTime: number; state: AudioContextState }, nodes, resumes };
}
