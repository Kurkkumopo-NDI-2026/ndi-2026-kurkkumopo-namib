import { describe, expect, it } from "vitest";
import { score } from "../game/mission";
import { type MissionState, startMission } from "../game/state";
import { territoryShare } from "../game/territory";
import { ENDING_FIELDS, endingTexts } from "./ending";

const someDone = startMission(1).objectives.map((objective, index) => ({ ...objective, done: index !== 2 }));

describe("endingTexts", () => {
  it("shows nothing while the mission runs", () => {
    expect(endingTexts(startMission(1))).toEqual({ title: "", reason: "", objectives: "", exploration: "", score: "" });
  });

  it("gives a text for every field of the end screen", () => {
    const won: MissionState = { ...startMission(1), outcome: "won" };
    expect(Object.keys(endingTexts(won)).sort()).toEqual([...ENDING_FIELDS].sort());
  });

  it("tells a won mission, the objectives done and the score", () => {
    const won: MissionState = { ...startMission(1), day: 4, outcome: "won", objectives: someDone };
    expect(endingTexts(won)).toEqual({
      title: "Mission accomplie",
      reason: "Stéphane a tenu les 4 jours du raid Dune 7.",
      objectives: "Objectifs remplis : 3 / 4",
      exploration: `Exploration : 0 / 10 sites, ${Math.floor(territoryShare(won) * 100)} % du territoire`,
      score: `Score ${score(won)}`,
    });
  });

  it("tells why the mission was lost, and on which day", () => {
    const thirst: MissionState = { ...startMission(1), day: 3, outcome: "lost", lossReason: "water" };
    expect(endingTexts(thirst)).toMatchObject({
      title: "Mission échouée",
      reason: "Plus d'eau : Stéphane s'est effondré, déshydraté. Jour 3 / 4.",
      objectives: "Objectifs remplis : 0 / 4",
    });
    const heat: MissionState = { ...thirst, day: 1, lossReason: "heat" };
    expect(endingTexts(heat).reason).toBe("Coup de chaleur : Stéphane a atteint 40 °C dans le cockpit. Jour 1 / 4.");
  });

  it("still ends a mission lost for a reason it was not told", () => {
    const lost: MissionState = { ...startMission(1), outcome: "lost" };
    expect(endingTexts(lost).reason).toBe("La mission est interrompue. Jour 1 / 4.");
  });
});
