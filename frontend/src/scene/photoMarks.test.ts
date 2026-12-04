import { describe, expect, it } from "vitest";
import { type MissionState, startMission } from "../game/state";
import { CANYON_VIEWS } from "../game/survey";
import { buildPhotoMarks } from "./photoMarks";
import { heightAt } from "./terrain";

const dawn = startMission(1);
const shown = (mission: MissionState): boolean[] => {
  const marks = buildPhotoMarks();
  marks.show(mission);
  return marks.group.children.map(({ visible }) => visible);
};

describe("buildPhotoMarks", () => {
  it("stands a beam and a ring on the ground over each view of the canyon", () => {
    const { group } = buildPhotoMarks();
    expect(group.name).toBe("PhotoMarks");
    expect(group.children.map(({ name }) => name)).toEqual(["photo-belvedere", "photo-seep", "photo-mouth"]);
    CANYON_VIEWS.forEach(({ x, z }, rank) => {
      const mark = group.children[rank];
      expect(mark.position.toArray()).toEqual([x, heightAt(x, z), z]);
      expect(mark.children).toHaveLength(2);
    });
  });

  it("shows the views left to photograph, and drops each one once taken", () => {
    expect(shown(dawn)).toEqual([true, true, true]);
    expect(shown({ ...dawn, survey: { ...dawn.survey, shots: [1] } })).toEqual([true, false, true]);
  });

  it("shows none once the canyon is mapped, or on another day", () => {
    const done = dawn.objectives.map((objective) => (objective.id === "survey" ? { ...objective, done: true } : objective));
    expect(shown({ ...dawn, objectives: done })).toEqual([false, false, false]);
    expect(shown({ ...dawn, day: 2 })).toEqual([false, false, false]);
  });
});
