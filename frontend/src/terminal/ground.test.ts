import { describe, expect, it } from "vitest";
import { CAMP_LAYOUT } from "../scene/assets";
import { VIPER } from "../scene/outdoor";
import { Canvas } from "./canvas";
import { CAMP_MARKS, campMark, drawGround, type Eye, type Mark, SAND_MARKS } from "./ground";

const BOX = { x: 0, y: 0, width: 21, height: 9 };
const NORTH_UP: Eye = { x: 0, z: 0, heading: Math.PI, range: 20 };
const STYLE = "1";

function seen(marks: readonly Mark[], eye = NORTH_UP, box = BOX) {
  const canvas = new Canvas(box.x + box.width, box.y + box.height);
  drawGround(canvas, box, eye, marks);
  return canvas.plain();
}

function at(lines: readonly string[], char: string): [number, number] {
  const row = lines.findIndex((line) => line.includes(char));
  return [[...lines[row]].indexOf(char), row];
}

describe("drawGround", () => {
  it("frames the view with corners and a reticle in the middle", () => {
    const lines = seen([]);
    expect(lines[0]).toBe(" ┌                 ┐");
    expect(lines[8]).toBe(" └                 ┘");
    expect(at(lines, "┼")).toEqual([10, 4]);
  });

  it("looks ahead of the camera: what lies behind the middle shows lower", () => {
    expect(at(seen([{ x: 0, z: -3, char: "A", style: STYLE }]), "A")).toEqual([10, 7]);
  });

  it("puts north up and east right when facing north", () => {
    const lines = seen([
      { x: 0, z: -10, char: "N", style: STYLE },
      { x: 5, z: -6, char: "E", style: STYLE },
    ]);
    expect(at(lines, "N")[1]).toBeLessThan(4);
    expect(at(lines, "E")[0]).toBeGreaterThan(10);
  });

  it("turns the ground with the heading of the camera", () => {
    const facingSouth = { ...NORTH_UP, heading: 0 };
    expect(at(seen([{ x: 5, z: 6, char: "E", style: STYLE }], facingSouth), "E")[0]).toBeLessThan(10);
  });

  it("leaves out what falls outside the view", () => {
    expect(seen([{ x: 0, z: 100, char: "F", style: STYLE }]).join("")).not.toContain("F");
  });

  it("draws inside its box, wherever it lies", () => {
    const lines = seen([], NORTH_UP, { x: 3, y: 2, width: 21, height: 9 });
    expect(lines[2]).toBe("    ┌                 ┐");
    expect(at(lines, "┼")).toEqual([13, 6]);
  });
});

describe("CAMP_MARKS", () => {
  it("marks every piece of the camp, and the snake", () => {
    expect(CAMP_MARKS).toHaveLength(CAMP_LAYOUT.length + 1);
    expect(CAMP_MARKS.at(-1)).toMatchObject({ x: VIPER.x, z: VIPER.z, char: "S" });
  });

  it("gives the tent and the helipad their symbol", () => {
    expect(CAMP_MARKS.find((mark) => mark.x === 0 && mark.z === 0)?.char).toBe("▲");
    expect(CAMP_MARKS.map((mark) => mark.char)).toContain("H");
  });

  it("falls back to a dot for a model without a symbol", () => {
    expect(campMark({ model: "cockpit", x: 1, z: 2, turn: 0 })).toMatchObject({ x: 1, z: 2, char: "·" });
  });
});

describe("SAND_MARKS", () => {
  it("strews the same dunes every time, around the camp", () => {
    expect(SAND_MARKS).toHaveLength(900);
    expect(SAND_MARKS.every((mark) => Math.abs(mark.x) <= 100 && Math.abs(mark.z) <= 100)).toBe(true);
    expect(new Set(SAND_MARKS.map((mark) => mark.char))).toEqual(new Set(["˜", "·"]));
  });
});
