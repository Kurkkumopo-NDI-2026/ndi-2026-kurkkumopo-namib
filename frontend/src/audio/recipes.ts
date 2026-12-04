/**
 * Every sound of the game as data: late-1980s electronics, square and triangle beeps, relays and modem tones, all
 * synthesised. Nothing here touches the audio API: the player turns these recipes into nodes.
 */

export type Wave = "sine" | "square" | "triangle" | "sawtooth" | "noise";
export type FilterKind = "lowpass" | "highpass" | "bandpass";

export interface Filter {
  readonly type: FilterKind;
  /** Cutoff or centre, in hertz. */
  readonly frequency: number;
  readonly q: number;
}

/** One voice of a short sound: a wave from a pitch, gliding to another, under an envelope. */
export interface Voice {
  readonly wave: Wave;
  /** Pitch at the start and at the end of the voice, in hertz; ignored for noise. */
  readonly from: number;
  readonly to: number;
  /** Seconds after the start of the sound the voice comes in. */
  readonly at: number;
  /** Seconds to rise to full level, to stay there, then to fade out. */
  readonly attack: number;
  readonly hold: number;
  readonly release: number;
  /** Peak level, from 0 to 1, before the master volume. */
  readonly gain: number;
  readonly filter: Filter | null;
}

/** A short sound. An unducked one is heard over the pause, which hushes everything else. */
export interface Recipe {
  readonly voices: readonly Voice[];
  readonly unducked: boolean;
}

function tone(wave: Wave, pitch: number, at: number, hold: number, gain: number, more: Partial<Voice> = {}): Voice {
  return { wave, from: pitch, to: pitch, at, attack: 0.005, hold, release: 0.04, gain, filter: null, ...more };
}

function noise(at: number, hold: number, gain: number, filter: Filter, more: Partial<Voice> = {}): Voice {
  return { wave: "noise", from: 0, to: 0, at, attack: 0.002, hold, release: 0.03, gain, filter, ...more };
}

function band(frequency: number, q = 1.5): Filter {
  return { type: "bandpass", frequency, q };
}

function low(frequency: number, q = 0.7): Filter {
  return { type: "lowpass", frequency, q };
}

/** Notes one after another, each `step` seconds long. */
function melody(wave: Wave, pitches: readonly number[], step: number, gain: number, more: Partial<Voice> = {}): Voice[] {
  return pitches.map((pitch, rank) => tone(wave, pitch, rank * step, step * 0.8, gain, more));
}

function sound(voices: readonly Voice[], unducked = false): Recipe {
  return { voices, unducked };
}

/** The hum of a lamp on the switchboard as it lights. */
const LAMP_BUZZ = tone("square", 100, 0.03, 0.1, 0.025, { filter: low(600) });

export const CUE_IDS = [
  "miraKey",
  "playerKey",
  "modem",
  "thinking",
  "presence",
  "lever",
  "switch",
  "button",
  "refusal",
  "servo",
  "screenOpen",
  "screenClose",
  "alarmSandstorm",
  "alarmSnake",
  "alarmKit",
  "beepSandstorm",
  "beepSnake",
  "beepKit",
  "reminder",
  "tick",
  "resolved",
  "failed",
  "forecast",
  "launch",
  "dock",
  "lowBattery",
  "breakdown",
  "lamp",
  "mapBlip",
  "fanfare",
  "handover",
  "takeBack",
  "proposal",
  "accept",
  "refuse",
  "pause",
  "resume",
  "dusk",
  "dawn",
  "lost",
  "won",
  "heartbeat",
] as const;
export type CueId = (typeof CUE_IDS)[number];

export const RECIPES: Readonly<Record<CueId, Recipe>> = {
  // The Minitel: a soft tick per character, a firmer key under the fingers, modem warbles for MIRA.
  miraKey: sound([noise(0, 0.004, 0.08, band(3000)), tone("triangle", 1200, 0, 0.008, 0.02)]),
  playerKey: sound([noise(0, 0.006, 0.16, band(1800)), noise(0, 0.01, 0.1, low(400))]),
  modem: sound([
    tone("square", 1200, 0, 0.06, 0.04, { to: 2400, filter: low(3000) }),
    tone("square", 1800, 0.07, 0.05, 0.035, { filter: low(3000) }),
    tone("square", 1300, 0.13, 0.04, 0.03, { filter: low(3000) }),
  ]),
  thinking: sound(melody("triangle", [1300, 2100, 1300, 2100], 0.07, 0.04)),
  presence: sound(melody("triangle", [880, 660, 880], 0.14, 0.09)),
  // The switchboard: relays and latches, then the lamp.
  lever: sound([noise(0, 0.02, 0.35, low(900)), noise(0.03, 0.01, 0.15, band(2500)), LAMP_BUZZ]),
  switch: sound([noise(0, 0.005, 0.25, band(3500, 3)), LAMP_BUZZ]),
  button: sound([noise(0, 0.008, 0.2, band(2000)), tone("triangle", 140, 0, 0.03, 0.1)]),
  refusal: sound([
    tone("square", 110, 0, 0.25, 0.07, { filter: low(500) }),
    tone("square", 116, 0, 0.25, 0.07, { filter: low(500) }),
  ]),
  servo: sound([
    tone("square", 180, 0, 0.08, 0.04, { to: 260, filter: low(1200) }),
    noise(0, 0.05, 0.05, band(1200)),
  ]),
  // The tubes: a thump and a rising whine as one fills the view, the reverse on leaving.
  screenOpen: sound([
    tone("sine", 70, 0, 0.08, 0.3, { to: 45 }),
    tone("triangle", 900, 0.02, 0.4, 0.02, { to: 3200, attack: 0.1, filter: low(4000) }),
  ]),
  screenClose: sound([
    tone("triangle", 3200, 0, 0.22, 0.02, { to: 600, filter: low(4000) }),
    tone("sine", 60, 0.05, 0.06, 0.2, { to: 30 }),
  ]),
  // Crises: one alarm per kind, short and unmistakable, a ticking countdown, then how it closed.
  alarmSandstorm: sound(melody("square", [520, 390, 520, 390], 0.2, 0.2, { filter: low(2500) })),
  alarmSnake: sound(melody("square", [740, 740, 740, 740, 740, 740], 0.08, 0.14, { filter: low(2500) })),
  alarmKit: sound([
    ...melody("triangle", [660, 880, 660], 0.13, 0.2),
    tone("square", 165, 0, 0.36, 0.06, { filter: low(800) }),
  ]),
  // Bip bip bip, at the pitch of each kind, again and again until Stéphane looks; then one soft reminder now and then.
  beepSandstorm: sound(melody("square", [520, 520, 520], 0.15, 0.12, { filter: low(2500) })),
  beepSnake: sound(melody("square", [740, 740, 740], 0.15, 0.1, { filter: low(2500) })),
  beepKit: sound(melody("square", [880, 880, 880], 0.15, 0.1, { filter: low(2500) })),
  reminder: sound([tone("triangle", 880, 0, 0.08, 0.06)]),
  tick: sound([noise(0, 0.004, 0.25, band(4000, 4)), tone("triangle", 1500, 0, 0.01, 0.05)]),
  resolved: sound([...melody("triangle", [523, 659, 784], 0.09, 0.14), tone("triangle", 1046, 0.27, 0.25, 0.12)]),
  failed: sound(melody("square", [330, 220], 0.22, 0.1, { filter: low(1500) })),
  forecast: sound(melody("triangle", [784, 587], 0.16, 0.08)),
  // Machines out at work.
  launch: sound([
    tone("square", 220, 0, 0.3, 0.05, { to: 440, filter: low(1500) }),
    tone("triangle", 880, 0.32, 0.08, 0.06),
  ]),
  dock: sound([
    tone("square", 440, 0, 0.3, 0.05, { to: 220, filter: low(1500) }),
    tone("triangle", 440, 0.32, 0.08, 0.06),
  ]),
  lowBattery: sound(melody("square", [1046, 1046], 0.12, 0.04, { filter: low(2500) })),
  breakdown: sound([
    tone("sawtooth", 160, 0, 0.6, 0.08, { to: 70, filter: low(900) }),
    noise(0, 0.3, 0.1, low(500)),
  ]),
  lamp: sound([{ ...LAMP_BUZZ, at: 0, hold: 0.15, gain: 0.04 }]),
  // The survey of Dune 7.
  mapBlip: sound([tone("triangle", 1568, 0, 0.03, 0.04)]),
  fanfare: sound([
    ...melody("triangle", [523, 659, 784], 0.1, 0.1),
    tone("triangle", 1046, 0.3, 0.35, 0.1),
    tone("square", 262, 0.3, 0.35, 0.03, { filter: low(1200) }),
  ]),
  // Who has the stick: MIRA taking over rises, Stéphane taking it back falls and clicks.
  handover: sound(melody("square", [392, 523, 784], 0.12, 0.06, { filter: low(1800) })),
  takeBack: sound([...melody("triangle", [784, 523], 0.12, 0.09), noise(0.26, 0.008, 0.15, band(2000))]),
  // Orders proposed by MIRA or the QG.
  proposal: sound([tone("triangle", 988, 0, 0.06, 0.07), tone("triangle", 1319, 0.08, 0.1, 0.07)]),
  accept: sound(melody("triangle", [659, 988], 0.07, 0.08)),
  refuse: sound(melody("triangle", [494, 370], 0.09, 0.07)),
  // The pause menu hushes the rest, so its tones go around the hush.
  pause: sound([tone("sine", 440, 0, 0.3, 0.06, { to: 330 })], true),
  resume: sound([tone("sine", 330, 0, 0.25, 0.06, { to: 440 })], true),
  // The day: falling at dusk, rising at dawn, a fall to the lowest notes for a loss.
  dusk: sound(melody("triangle", [392, 330, 262], 0.3, 0.07, { filter: low(1500) })),
  dawn: sound(melody("triangle", [262, 330, 392, 523], 0.2, 0.07).map((voice) => ({ ...voice, at: voice.at + 1.2 }))),
  lost: sound([
    tone("square", 196, 0, 0.35, 0.07, { filter: low(900) }),
    tone("square", 185, 0.4, 0.35, 0.07, { filter: low(900) }),
    tone("square", 147, 0.8, 0.8, 0.07, { filter: low(900), release: 0.4 }),
  ]),
  won: sound([
    ...melody("triangle", [523, 659, 784, 1046], 0.12, 0.1),
    ...melody("triangle", [784, 1046], 0.16, 0.1).map((voice) => ({ ...voice, at: voice.at + 0.55 })),
    tone("square", 262, 0.55, 0.5, 0.03, { filter: low(1200) }),
  ]),
  // A lub-dub, deep enough to be felt more than heard.
  heartbeat: sound([
    tone("sine", 55, 0, 0.07, 0.5, { to: 40, attack: 0.01, release: 0.08 }),
    tone("sine", 50, 0.22, 0.06, 0.35, { to: 38, attack: 0.01, release: 0.08 }),
  ]),
};

/** Seconds from the start of a sound to the end of its last voice. */
export function lengthOf(recipe: Recipe): number {
  return Math.max(0, ...recipe.voices.map((voice) => voice.at + voice.attack + voice.hold + voice.release));
}

/** The continuous layers of the place. */
export const LAYER_IDS = ["hum", "whine", "wind", "sand", "climate", "generator", "rotor"] as const;
export type LayerId = (typeof LAYER_IDS)[number];

/** A source of a layer: a steady wave at a pitch, or noise, mixed at a share. */
export interface Source {
  readonly wave: Wave;
  readonly pitch: number;
  readonly gain: number;
}

/** A layer that never stops: its sources through a filter, faded in and out by the soundscape. */
export interface Layer {
  readonly sources: readonly Source[];
  readonly filter: Filter;
  /** Level at full presence, before the master volume. */
  readonly gain: number;
}

export const LAYERS: Readonly<Record<LayerId, Layer>> = {
  // Mains hum of the cockpit and its harmonics.
  hum: {
    sources: [
      { wave: "sine", pitch: 50, gain: 1 },
      { wave: "sine", pitch: 100, gain: 0.5 },
      { wave: "triangle", pitch: 150, gain: 0.15 },
    ],
    filter: low(400),
    gain: 0.025,
  },
  // The line frequency of the tubes: barely there, as in a real room of cathode-ray sets.
  whine: { sources: [{ wave: "sine", pitch: 15625, gain: 1 }], filter: { type: "highpass", frequency: 8000, q: 0.7 }, gain: 0.002 },
  // The wind outside, heard through the walls: the soundscape moves its band with the speed.
  wind: { sources: [{ wave: "noise", pitch: 0, gain: 1 }], filter: band(400, 0.7), gain: 0.3 },
  sand: { sources: [{ wave: "noise", pitch: 0, gain: 1 }], filter: band(2600, 0.8), gain: 0.08 },
  climate: {
    sources: [
      { wave: "noise", pitch: 0, gain: 1 },
      { wave: "sine", pitch: 118, gain: 0.15 },
    ],
    filter: low(900, 0.5),
    gain: 0.08,
  },
  generator: {
    sources: [
      { wave: "sawtooth", pitch: 38, gain: 1 },
      { wave: "sawtooth", pitch: 39.3, gain: 0.8 },
      { wave: "square", pitch: 76, gain: 0.3 },
    ],
    filter: low(260, 2),
    gain: 0.08,
  },
  rotor: {
    sources: [
      { wave: "sawtooth", pitch: 120, gain: 1 },
      { wave: "sawtooth", pitch: 241, gain: 0.4 },
      { wave: "noise", pitch: 0, gain: 0.3 },
    ],
    filter: low(1600, 1),
    gain: 0.06,
  },
};
