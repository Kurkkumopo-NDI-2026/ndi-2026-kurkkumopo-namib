import type { Mesh, MeshBasicMaterial } from "three";
import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { DUNE_CELLS } from "../game/survey";
import { buildDuneMarks } from "./duneMarks";
import { heightAt } from "./terrain";
import { KEEP_AS_DRAWN } from "./thermal";

const colourOf = (mark: Mesh) => (mark.material as MeshBasicMaterial).color.getHex();

describe("buildDuneMarks", () => {
  it("sets a mark on the sand at the centre of each cell of Dune 7, left as drawn by the thermal pass", () => {
    const { group } = buildDuneMarks();
    expect(group.name).toBe(KEEP_AS_DRAWN);
    expect(group.children).toHaveLength(DUNE_CELLS.length);
    const [first] = group.children;
    expect(first.position.x).toBe(DUNE_CELLS[0].x);
    expect(first.position.z).toBe(DUNE_CELLS[0].z);
    expect(first.position.y).toBeCloseTo(heightAt(DUNE_CELLS[0].x, DUNE_CELLS[0].z) + 0.3);
  });

  it("shows the cells left bright and the mapped ones dark", () => {
    const marks = buildDuneMarks();
    const mission = startMission(1);
    marks.show({ ...mission, survey: { ...mission.survey, mapped: [2] } });
    const [left, , mapped] = marks.group.children as Mesh[];
    expect(colourOf(left)).toBe(0xfff2c8);
    expect(colourOf(mapped)).toBe(0x16241c);
    marks.show(mission);
    expect(colourOf(mapped)).toBe(0xfff2c8);
  });
});
