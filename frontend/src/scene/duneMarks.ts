import { BoxGeometry, Group, Mesh, MeshBasicMaterial } from "three";
import type { MissionState } from "../game/state";
import { DUNE_CELLS, surveyCells } from "../game/survey";
import { heightAt } from "./terrain";
import { KEEP_AS_DRAWN } from "./thermal";

/** A mark is a low block on the sand, wide enough to be read from the survey height. */
const SIZE = 1.8;
const HEIGHT = 1;
/** Cells left to map glow bright; mapped cells go dark, so that both read in every vision mode. */
const LEFT = 0xfff2c8;
const MAPPED = 0x16241c;

/** The marks on the sand at the centre of each cell of Dune 7, for the drone feed. */
export interface DuneMarks {
  readonly group: Group;
  /** Marks the cells as the survey stands. */
  show(mission: MissionState): void;
}

export function buildDuneMarks(): DuneMarks {
  const group = new Group();
  group.name = KEEP_AS_DRAWN;
  const geometry = new BoxGeometry(SIZE, HEIGHT, SIZE);
  const left = new MeshBasicMaterial({ color: LEFT });
  const mapped = new MeshBasicMaterial({ color: MAPPED });
  const marks = DUNE_CELLS.map(({ x, z }) => {
    const mark = new Mesh(geometry, left);
    mark.position.set(x, heightAt(x, z) + HEIGHT * 0.3, z);
    group.add(mark);
    return mark;
  });
  return {
    group,
    show(mission) {
      surveyCells(mission).forEach((cell, index) => {
        marks[index].material = cell.mapped ? mapped : left;
      });
    },
  };
}
