import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import { territoryShare } from "../game/territory";
import { raidRecap } from "../mira/recap";
import { ENDING_FIELDS, endingChoiceOf, endingEntries, endingRecap, endingTexts } from "./ending";

const won: MissionState = { ...startMission(1), day: 4, outcome: "won" };
const thirst: MissionState = { ...startMission(1), day: 3, outcome: "lost", lossReason: "water" };

describe("endingTexts", () => {
  it("shows nothing while the mission runs", () => {
    expect(endingTexts(startMission(1))).toEqual({ title: "", reason: "", exploration: "", hint: "" });
  });

  it("gives a text for every field of the end screen", () => {
    expect(Object.keys(endingTexts(won)).sort()).toEqual([...ENDING_FIELDS].sort());
  });

  it("tells the raid held to its end, before MIRA's last recap", () => {
    expect(endingTexts(won)).toEqual({
      title: "RAID TERMINE · 4 JOURS DANS LE NAMIB",
      reason: "Stéphane a tenu les 4 jours du raid Dune 7.",
      exploration: `Exploration : 0 / 10 sites, ${Math.floor(territoryShare(won) * 100)} % du territoire`,
      hint: "Dernier rapport de MIRA :",
    });
  });

  it("tells why Stéphane did not hold, on which day, and that the day can start again", () => {
    expect(endingTexts(thirst)).toEqual({
      title: "Stéphane n'a pas tenu",
      reason: "Plus d'eau : Stéphane s'est effondré, déshydraté. Jour 3 / 4.",
      exploration: `Exploration : 0 / 10 sites, ${Math.floor(territoryShare(thirst) * 100)} % du territoire`,
      hint: "Le jour 3 peut reprendre à l'aube, comme il était.",
    });
    const heat: MissionState = { ...thirst, day: 1, lossReason: "heat" };
    expect(endingTexts(heat).reason).toBe("Coup de chaleur : Stéphane a atteint 40 °C dans le cockpit. Jour 1 / 4.");
  });

  it("still ends a mission lost for a reason it was not told", () => {
    const lost: MissionState = { ...startMission(1), outcome: "lost" };
    expect(endingTexts(lost).reason).toBe("La mission est interrompue. Jour 1 / 4.");
  });
});

describe("endingEntries", () => {
  it("offers the lost day again first, then the raid", () => {
    expect(endingEntries(thirst)).toEqual([
      { choice: "day", key: "1", label: "Recommencer le jour 3" },
      { choice: "raid", key: "2", label: "Recommencer le raid" },
    ]);
  });

  it("offers to play again once the raid is won, and nothing while it runs", () => {
    expect(endingEntries(won)).toEqual([{ choice: "raid", key: "1", label: "Rejouer" }]);
    expect(endingEntries(startMission(1))).toEqual([]);
  });

  it("picks an entry by its digit, on the top row or the keypad", () => {
    expect(endingChoiceOf(thirst, "Digit1")).toBe("day");
    expect(endingChoiceOf(thirst, "Numpad2")).toBe("raid");
    expect(endingChoiceOf(won, "Digit1")).toBe("raid");
    expect(endingChoiceOf(won, "Digit2")).toBeNull();
    expect(endingChoiceOf(thirst, "Space")).toBeNull();
    expect(endingChoiceOf(startMission(1), "Digit1")).toBeNull();
  });
});

describe("endingRecap", () => {
  it("gives MIRA's last recap once won, and nothing otherwise", () => {
    expect(endingRecap(won, 2)).toEqual(raidRecap(won, 2));
    expect(endingRecap(thirst, 2)).toEqual([]);
    expect(endingRecap(startMission(1), 0)).toEqual([]);
  });
});
