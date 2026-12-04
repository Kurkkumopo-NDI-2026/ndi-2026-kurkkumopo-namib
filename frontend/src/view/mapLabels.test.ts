import { describe, expect, it } from "vitest";
import { besideSpots, cornerSpots, type Label, markBox, placeLabels, textBox } from "./mapLabels";

const BOUNDS = [0, 0, 400, 300] as const;

function label(words: string, x: number, y: number, kept = false): Label {
  return { words, tone: "ink", size: 10, spots: [...besideSpots([x, y], 10)], kept };
}

function written(shapes: ReturnType<typeof placeLabels>): string[] {
  return shapes.flatMap((shape) => (shape.kind === "text" ? [`${shape.text} ${shape.x},${shape.y} ${shape.align}`] : []));
}

describe("textBox", () => {
  it("measures a text of the monospace from its anchor, by its alignment, with a margin", () => {
    expect(textBox("ABCDE", 10, { x: 100, y: 50, align: "left" })).toEqual([98, 43, 132, 57]);
    expect(textBox("ABCDE", 10, { x: 100, y: 50, align: "center" })).toEqual([83, 43, 117, 57]);
    expect(textBox("ABCDE", 10, { x: 100, y: 50, align: "right" })).toEqual([68, 43, 102, 57]);
  });
});

describe("placeLabels", () => {
  it("writes each label on a dark plate, at its first spot when nothing is there", () => {
    const shapes = placeLabels([label("CAMP", 100, 100)], [], BOUNDS);
    expect(shapes).toEqual([
      { kind: "rect", x: 108, y: 93, width: 28, height: 14, tone: "back", fill: true },
      { kind: "text", x: 110, y: 100, text: "CAMP", tone: "ink", size: 10, align: "left" },
    ]);
  });

  it("moves a label off the ones written before it and off the marks", () => {
    const shapes = placeLabels([label("UN", 100, 100), label("DEUX", 100, 100)], [markBox([94, 100], 4)], BOUNDS);
    expect(written(shapes)).toEqual(["UN 110,100 left", "DEUX 100,86 center"]);
  });

  it("keeps labels in the frame", () => {
    expect(written(placeLabels([label("BORD", 395, 100)], [], BOUNDS))).toEqual(["BORD 385,100 right"]);
  });

  it("drops a label with no free spot, unless it is kept, then at its first spot in the frame or at all", () => {
    const crowd = [label("UN", 100, 100), label("DEUX", 100, 100), label("TROIS", 100, 100), label("QUATRE", 100, 100)];
    expect(written(placeLabels([...crowd, label("CINQ", 100, 100)], [], BOUNDS))).toHaveLength(4);
    expect(written(placeLabels([...crowd, label("CINQ", 100, 100, true)], [], BOUNDS)).at(-1)).toBe("CINQ 110,100 left");
    const out = { ...label("LOIN", 900, 100, true) };
    expect(written(placeLabels([out], [], BOUNDS))).toEqual(["LOIN 910,100 left"]);
  });
});

describe("the spots round a point", () => {
  it("go right, left, above and below, or at the four corners", () => {
    expect(besideSpots([10, 20], 5).map(({ x, y }) => [x, y])).toEqual([
      [15, 20],
      [5, 20],
      [10, 11],
      [10, 29],
    ]);
    expect(cornerSpots([10, 20], 5).map(({ x, y, align }) => [x, y, align])).toEqual([
      [15, 15, "left"],
      [15, 25, "left"],
      [5, 15, "right"],
      [5, 25, "right"],
    ]);
  });
});
