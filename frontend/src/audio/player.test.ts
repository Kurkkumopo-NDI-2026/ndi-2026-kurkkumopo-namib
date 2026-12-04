import { afterEach, describe, expect, it, vi } from "vitest";
import { startMission } from "../game/state";
import { fakeContext, type FakeNode } from "./fakeContext";
import { browserContext, createPlayer, FADE, LIMITER, TRIM } from "./player";
import { LAYER_IDS, LAYERS, RECIPES } from "./recipes";
import { soundscape } from "./soundscape";

const SCAPE = soundscape({ mission: startMission(2019), focused: null, paused: false });

function chainOf(node: FakeNode): string[] {
  const next = node.outputs[0];
  return next ? [node.kind, ...chainOf(next)] : [node.kind];
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("browserContext", () => {
  it("opens the browser's audio, or none where there is no audio", () => {
    expect(browserContext()).toBeNull();
    const AudioContext = vi.fn(function (this: { opened: boolean }) {
      this.opened = true;
    });
    vi.stubGlobal("AudioContext", AudioContext);
    expect(browserContext()).toEqual({ opened: true });
  });
});

describe("createPlayer", () => {
  it("leads every layer through the hush, the dullness, the volume and the limiter to the speakers", () => {
    const { context, nodes } = fakeContext();
    createPlayer(context);
    const limiter = nodes.find(({ kind }) => kind === "compressor")!;
    expect(limiter.params.threshold.value).toBe(LIMITER.threshold);
    expect(limiter.params.ratio.value).toBe(LIMITER.ratio);
    const sources = nodes.filter(({ kind }) => kind === "oscillator" || kind === "buffer");
    const count = LAYER_IDS.reduce((sum, id) => sum + LAYERS[id].sources.length, 0);
    expect(sources).toHaveLength(count);
    for (const source of sources) {
      expect(source.started).toBe(0);
      expect(chainOf(source)).toEqual([
        source.kind,
        "gain",
        "filter",
        "gain",
        "gain",
        "filter",
        "gain",
        "compressor",
        "gain",
        "destination",
      ]);
    }
    const trim = limiter.outputs[0];
    expect(trim.params.gain.value).toBe(TRIM);
  });

  it("loops the same white noise for every noise source", () => {
    const { context, nodes } = fakeContext();
    createPlayer(context);
    const loops = nodes.filter(({ kind }) => kind === "buffer");
    expect(loops.every(({ loop, buffer }) => loop && buffer === loops[0].buffer)).toBe(true);
    const samples = loops[0].buffer!.getChannelData(0);
    expect(samples).toHaveLength(200);
    expect(Math.max(...samples)).toBeLessThanOrEqual(1);
    expect(Math.min(...samples)).toBeGreaterThanOrEqual(-1);
    expect(new Set(samples).size).toBeGreaterThan(150);
  });

  it("fades the layers, the hush, the dullness and the volume towards the soundscape, once per change", () => {
    const { context, nodes } = fakeContext();
    const player = createPlayer(context);
    const fades = () => nodes.flatMap(({ params }) => Object.values(params).flatMap(({ calls }) => calls));
    player.mix(SCAPE, 0.36);
    const first = fades();
    expect(first).toContain("gain fade 0.36 at 0");
    expect(first).toContain(`gain fade ${LAYERS.hum.gain} at 0`);
    expect(first).toContain(`frequency fade ${SCAPE.dull} at 0`);
    player.mix(SCAPE, 0.36);
    expect(fades()).toEqual(first);
    const rotor = { ...SCAPE.layers.rotor, level: 1, pitch: 1.5 };
    player.mix({ ...SCAPE, duck: 0.05, layers: { ...SCAPE.layers, rotor } }, 0.36);
    const now = fades();
    expect(now).toHaveLength(first.length + 4);
    expect(now).toEqual(
      expect.arrayContaining(["gain fade 0.05 at 0", `gain fade ${LAYERS.rotor.gain} at 0`, "frequency fade 180 at 0"]),
    );
    expect(FADE).toBeGreaterThan(0.1);
  });

  it("plays each voice of a sound under its envelope, then stops it", () => {
    const { context, nodes } = fakeContext();
    const player = createPlayer(context);
    context.currentTime = 2;
    const before = nodes.length;
    player.play(RECIPES.launch, 0.5);
    const made = nodes.slice(before);
    const oscillators = made.filter(({ kind }) => kind === "oscillator");
    expect(oscillators).toHaveLength(2);
    const [glide] = oscillators;
    expect(glide.type).toBe("square");
    expect(glide.started).toBeCloseTo(2.01);
    expect(glide.stopped).toBeCloseTo(2.01 + 0.005 + 0.3 + 0.04 + 0.01);
    expect(glide.params.frequency.calls[0]).toMatch(/^frequency set 220 at 2.01/);
    expect(glide.params.frequency.calls[1]).toMatch(/^frequency curve 440 at/);
    expect(chainOf(glide).slice(0, 3)).toEqual(["oscillator", "filter", "gain"]);
    const envelope = glide.outputs[0].outputs[0];
    expect(envelope.params.gain.calls[1]).toMatch(/^gain line 0.025 at/);
    expect(chainOf(oscillators[1]).slice(0, 2)).toEqual(["oscillator", "gain"]);
  });

  it("plays noise voices without a pitch, and the tones of the pause over the hush", () => {
    const { context, nodes } = fakeContext();
    const player = createPlayer(context);
    const before = nodes.length;
    player.play(RECIPES.tick, 1);
    const noise = nodes.slice(before).find(({ kind }) => kind === "buffer")!;
    expect(noise.loop).toBe(true);
    expect(chainOf(noise)).toHaveLength(9);
    const after = nodes.length;
    player.play(RECIPES.pause, 1);
    const tone = nodes.slice(after).find(({ kind }) => kind === "oscillator")!;
    expect(chainOf(tone)).toEqual(["oscillator", "gain", "gain", "compressor", "gain", "destination"]);
  });
});
