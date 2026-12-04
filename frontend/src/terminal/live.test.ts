import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { FRAME_MS, LIVE_FRAMES, liveFrame, playLive } from "./live";

const PLAIN = { url: "https://mirage.test", color: false };

describe("liveFrame", () => {
  it("draws the drone feed in 80 columns with its caption", () => {
    const lines = liveFrame(new Game(), PLAIN, 0).split("\n");
    expect(Math.max(...lines.map((line) => [...line].length))).toBeLessThanOrEqual(80);
    expect(lines.join("\n")).toContain(`image 1/${LIVE_FRAMES}`);
  });

  it("clears the terminal between frames only in colour", () => {
    expect(liveFrame(new Game(), { ...PLAIN, color: true }, 0).startsWith("\u001b[H")).toBe(true);
    expect(liveFrame(new Game(), PLAIN, 0).startsWith("\n")).toBe(true);
  });
});

describe("playLive", () => {
  it("sends every frame while the game runs, in less than 10 seconds", async () => {
    const game = new Game();
    const frames: string[] = [];
    const waits: number[] = [];
    await playLive(game, PLAIN, (chunk) => frames.push(chunk), async (ms) => {
      waits.push(ms);
    });
    expect(frames).toHaveLength(LIVE_FRAMES);
    expect(waits.reduce((sum, ms) => sum + ms, 0)).toBeLessThan(10_000);
    expect(game.seconds).toBe((LIVE_FRAMES * FRAME_MS) / 1000);
  });
});
