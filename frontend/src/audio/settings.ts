/** Where the settings of the sound are kept between visits: the browser's storage, or a fake in tests. */
export interface Store {
  read(key: string): string | null;
  /** False when the browser keeps nothing: the setting then lasts the visit only. */
  write(key: string, value: string): boolean;
}

export interface SoundSettings {
  /** Master volume, from 0 to 1. */
  readonly volume: number;
  readonly muted: boolean;
}

/** What a control of the menu does to the sound. */
export type SoundKnob = "softer" | "louder" | "mute";

/** A moderate start: the game may suddenly sound in a quiet room. */
export const START_VOLUME = 0.6;
export const VOLUME_STEP = 0.1;
const VOLUME_KEY = "mirage.volume";
const MUTED_KEY = "mirage.muted";

function clampVolume(volume: number): number {
  return Math.round(Math.min(1, Math.max(0, volume)) * 10) / 10;
}

/** The settings kept, or the start ones for what was never kept or is unreadable. */
export function loadSettings(store: Store): SoundSettings {
  const volume = Number.parseFloat(store.read(VOLUME_KEY) ?? "");
  return {
    volume: Number.isFinite(volume) ? clampVolume(volume) : START_VOLUME,
    muted: store.read(MUTED_KEY) === "true",
  };
}

/** Keeps the settings. */
export function saveSettings(store: Store, settings: SoundSettings): void {
  store.write(VOLUME_KEY, String(settings.volume));
  store.write(MUTED_KEY, String(settings.muted));
}

/** The settings once a control is worked. A change of volume also brings the sound back. */
export function turn(settings: SoundSettings, knob: SoundKnob): SoundSettings {
  if (knob === "mute") {
    return { ...settings, muted: !settings.muted };
  }
  const step = knob === "louder" ? VOLUME_STEP : -VOLUME_STEP;
  return { volume: clampVolume(settings.volume + step), muted: false };
}

/** The gain of the master: the square of the volume, closer to what the ear hears as half as loud. */
export function outputGain(settings: SoundSettings): number {
  return settings.muted ? 0 : settings.volume * settings.volume;
}

/** The browser's local storage, kept in memory as well where it refuses to keep anything. */
export function browserStore(): Store {
  const kept = new Map<string, string>();
  return {
    read(key) {
      try {
        return globalThis.localStorage.getItem(key) ?? kept.get(key) ?? null;
      } catch {
        return kept.get(key) ?? null;
      }
    },
    write(key, value) {
      kept.set(key, value);
      try {
        globalThis.localStorage.setItem(key, value);
        return true;
      } catch {
        return false;
      }
    },
  };
}
