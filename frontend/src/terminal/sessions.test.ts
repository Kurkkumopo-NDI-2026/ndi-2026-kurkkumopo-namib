import { describe, expect, it } from "vitest";
import { Game } from "./game";
import { IDLE_MS, Sessions } from "./sessions";

describe("Sessions", () => {
  it("keeps one game per client", () => {
    const sessions = new Sessions();
    const game = sessions.gameOf("a", 0);
    expect(sessions.gameOf("a", 1000)).toBe(game);
    expect(sessions.gameOf("b", 1000)).not.toBe(game);
    expect(sessions.size).toBe(2);
  });

  it("runs the game for the time that went by between two visits", () => {
    const sessions = new Sessions();
    const game = sessions.gameOf("a", 10_000);
    expect(game.seconds).toBe(0);
    sessions.gameOf("a", 12_000);
    expect(game.seconds).toBe(2);
  });

  it("forgets a game left alone too long", () => {
    const sessions = new Sessions(() => new Game(7));
    const game = sessions.gameOf("a", 0);
    sessions.gameOf("b", IDLE_MS + 1);
    expect(sessions.size).toBe(1);
    expect(sessions.gameOf("a", IDLE_MS + 2)).not.toBe(game);
  });
});
