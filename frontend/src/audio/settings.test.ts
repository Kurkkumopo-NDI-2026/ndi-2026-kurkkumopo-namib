import { afterEach, describe, expect, it, vi } from "vitest";
import { browserStore, loadSettings, outputGain, saveSettings, START_VOLUME, type Store, turn } from "./settings";

function memoryStore(entries: Record<string, string> = {}): Store & { entries: Record<string, string> } {
  return {
    entries,
    read: (key) => entries[key] ?? null,
    write: (key, value) => {
      entries[key] = value;
      return true;
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("sound settings", () => {
  it("start at a moderate volume, not muted", () => {
    expect(loadSettings(memoryStore())).toEqual({ volume: START_VOLUME, muted: false });
    expect(loadSettings(memoryStore({ "mirage.volume": "loud" })).volume).toBe(START_VOLUME);
  });

  it("are kept and read back, the volume within bounds", () => {
    const store = memoryStore();
    saveSettings(store, { volume: 0.3, muted: true });
    expect(store.entries).toEqual({ "mirage.volume": "0.3", "mirage.muted": "true" });
    expect(loadSettings(store)).toEqual({ volume: 0.3, muted: true });
    expect(loadSettings(memoryStore({ "mirage.volume": "7" })).volume).toBe(1);
  });

  it("turn up and down by steps within bounds, which brings the sound back, and mute in turn", () => {
    const start = { volume: 0.6, muted: true };
    expect(turn(start, "louder")).toEqual({ volume: 0.7, muted: false });
    expect(turn(start, "softer")).toEqual({ volume: 0.5, muted: false });
    expect(turn({ volume: 1, muted: false }, "louder").volume).toBe(1);
    expect(turn({ volume: 0, muted: false }, "softer").volume).toBe(0);
    expect(turn(start, "mute").muted).toBe(false);
    expect(turn(turn(start, "mute"), "mute").muted).toBe(true);
  });

  it("give the master gain, silent when muted", () => {
    expect(outputGain({ volume: 0.5, muted: false })).toBe(0.25);
    expect(outputGain({ volume: 0.5, muted: true })).toBe(0);
  });
});

describe("browserStore", () => {
  it("keeps the settings in the browser's local storage", () => {
    const items = new Map<string, string>([["mirage.volume", "0.4"]]);
    vi.stubGlobal("localStorage", {
      getItem: (key: string) => items.get(key) ?? null,
      setItem: (key: string, value: string) => items.set(key, value),
    });
    const store = browserStore();
    expect(store.read("mirage.volume")).toBe("0.4");
    expect(store.read("mirage.muted")).toBeNull();
    expect(store.write("mirage.muted", "true")).toBe(true);
    expect(items.get("mirage.muted")).toBe("true");
  });

  it("keeps them for the visit where the browser refuses", () => {
    vi.stubGlobal("localStorage", {
      getItem: () => {
        throw new Error("denied");
      },
      setItem: () => {
        throw new Error("denied");
      },
    });
    const store = browserStore();
    expect(store.read("mirage.volume")).toBeNull();
    expect(store.write("mirage.volume", "0.2")).toBe(false);
    expect(store.read("mirage.volume")).toBe("0.2");
  });

  it("falls back on what the visit kept when the storage has nothing", () => {
    vi.stubGlobal("localStorage", { getItem: () => null, setItem: () => undefined });
    const store = browserStore();
    store.write("mirage.volume", "0.9");
    expect(store.read("mirage.volume")).toBe("0.9");
  });
});
