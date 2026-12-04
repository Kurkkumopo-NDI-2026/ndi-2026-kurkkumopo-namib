import { describe, expect, it } from "vitest";
import { choiceOf, isPaused, isStart, letGo, PAUSE_START, pauseMenu, soundRow } from "./pause";

const shownLabels = (menu: ReturnType<typeof pauseMenu>) =>
  menu.entries.filter(({ shown }) => shown).map(({ key, label }) => `${key} ${label}`);

describe("the pause", () => {
  it("holds the game on the first screen and while open, not once closed", () => {
    expect(isPaused(PAUSE_START)).toBe(true);
    expect(isPaused("open")).toBe(true);
    expect(isPaused("closed")).toBe(false);
  });

  it("opens when the look is let go during the game, and leaves the first screen as it is", () => {
    expect(letGo("closed")).toBe("open");
    expect(letGo("open")).toBe("open");
    expect(letGo(PAUSE_START)).toBe(PAUSE_START);
  });
});

describe("pauseMenu", () => {
  it("is not shown on the first screen, which is black", () => {
    expect(pauseMenu(PAUSE_START, true).shown).toBe(false);
    expect(isStart(PAUSE_START)).toBe(true);
    expect(isStart("open")).toBe(false);
  });

  it("offers to skip the visit while it runs", () => {
    const menu = pauseMenu("open", true);
    expect(menu).toMatchObject({ shown: true, title: "Pause" });
    expect(shownLabels(menu)).toEqual([
      "1 Reprendre",
      "2 Passer la visite",
      "3 Recommencer le jour",
      "4 Recommencer le raid",
    ]);
  });

  it("drops the skip once the visit is over", () => {
    expect(shownLabels(pauseMenu("open", false))).toEqual(["1 Reprendre", "3 Recommencer le jour", "4 Recommencer le raid"]);
  });

  it("hides itself once closed", () => {
    expect(pauseMenu("closed", false).shown).toBe(false);
  });
});

describe("choiceOf", () => {
  it("picks the entry of a digit, on the top row or the keypad", () => {
    expect(choiceOf("open", true, "Digit1")).toBe("resume");
    expect(choiceOf("open", true, "Numpad2")).toBe("skip");
    expect(choiceOf("open", false, "Digit3")).toBe("day");
    expect(choiceOf("open", false, "Numpad4")).toBe("raid");
  });

  it("starts the simulation on Enter or Space from the first screen, and on no other key", () => {
    expect(choiceOf(PAUSE_START, true, "Enter")).toBe("resume");
    expect(choiceOf(PAUSE_START, true, "NumpadEnter")).toBe("resume");
    expect(choiceOf(PAUSE_START, true, "Space")).toBe("resume");
    expect(choiceOf(PAUSE_START, true, "Digit1")).toBeNull();
  });

  it("ignores the entries not shown, the other keys, and every key once closed", () => {
    expect(choiceOf("open", false, "Digit2")).toBeNull();
    expect(choiceOf(PAUSE_START, true, "Digit3")).toBeNull();
    expect(choiceOf("open", true, "Digit5")).toBeNull();
    expect(choiceOf("open", true, "KeyA")).toBeNull();
    expect(choiceOf("open", true, "NumpadEnter")).toBeNull();
    expect(choiceOf("closed", true, "Digit1")).toBeNull();
  });
});

describe("soundRow", () => {
  it("shows the volume, or that the sound is cut, and what M does", () => {
    expect(soundRow({ volume: 0.6, muted: false })).toEqual({ level: "Son : 60 %", mute: "M · Couper" });
    expect(soundRow({ volume: 0.6, muted: true })).toEqual({ level: "Son : coupé", mute: "M · Remettre" });
  });
});
