import { describe, expect, it } from "vitest";
import { Canvas } from "./canvas";

const RESET = "\u001b[0m";

describe("Canvas", () => {
  it("starts blank at its size", () => {
    const canvas = new Canvas(4, 2);
    expect(canvas.plain()).toEqual(["", ""]);
    expect([canvas.width, canvas.height]).toEqual([4, 2]);
  });

  it("writes text where it is put", () => {
    const canvas = new Canvas(6, 2);
    canvas.write(1, 1, "ab");
    expect(canvas.plain()).toEqual(["", " ab"]);
  });

  it("counts a character beyond the basic plane as one column", () => {
    const canvas = new Canvas(3, 1);
    canvas.write(0, 0, "é▓…");
    expect(canvas.plain()).toEqual(["é▓…"]);
  });

  it("clips text past any edge", () => {
    const canvas = new Canvas(3, 1);
    canvas.write(-1, 0, "abcde");
    canvas.write(0, -1, "x");
    canvas.write(0, 1, "y");
    expect(canvas.plain()).toEqual(["bcd"]);
  });

  it("lets a later write cover an earlier one", () => {
    const canvas = new Canvas(3, 1);
    canvas.write(0, 0, "abc");
    canvas.write(1, 0, "Z");
    expect(canvas.plain()).toEqual(["aZc"]);
  });

  it("colors each run of the same style once", () => {
    const canvas = new Canvas(5, 1);
    canvas.write(0, 0, "ab", "1");
    canvas.write(2, 0, "c");
    canvas.write(3, 0, "d", "31");
    expect(canvas.colored()).toEqual([`${RESET}\u001b[1mab${RESET}c${RESET}\u001b[31md${RESET}`]);
  });

  it("keeps styled spaces at the end of a row and drops plain ones", () => {
    const canvas = new Canvas(5, 2);
    canvas.write(0, 0, "  ", "44");
    canvas.write(0, 1, "a  ");
    expect(canvas.colored()).toEqual([`${RESET}\u001b[44m  ${RESET}`, "a"]);
  });
});
