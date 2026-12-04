import { describe, expect, it } from "vitest";
import { AMBER, GREEN } from "../scene/palette";
import type { ScreenPage } from "../scene/screens";
import { Canvas } from "./canvas";
import { banner, bodyRows, drawMonitor, fit, foreground } from "./monitor";

const page: ScreenPage = {
  title: "ALERTES",
  ink: GREEN,
  lines: ["RIEN A SIGNALER", { text: "BATTERIE FAIBLE", tone: "warning" }, { text: "PANNE", tone: "danger" }],
  keys: "F1 AIDE",
};

function drawn(box = { x: 0, y: 0, width: 22, height: 7 }, shown = page, label = "") {
  const canvas = new Canvas(box.x + box.width, box.y + box.height);
  drawMonitor(canvas, box, shown, label);
  return canvas;
}

describe("fit", () => {
  it("leaves a text that fits as it is", () => {
    expect(fit("JOUR 1", 6)).toBe("JOUR 1");
  });

  it("stops at the last whole word", () => {
    expect(fit("OBJECTIFS DU JOUR", 15)).toBe("OBJECTIFS DU…");
  });

  it("drops the punctuation left before the cut", () => {
    expect(fit("ENERGIE : 8 KWH", 11)).toBe("ENERGIE…");
  });

  it("cuts inside a word too long to stop at a space", () => {
    expect(fit("CARTOGRAPHIER", 6)).toBe("CARTO…");
    expect(fit("A CARTOGRAPHIER", 9)).toBe("A CARTOG…");
  });
});

describe("drawMonitor", () => {
  it("frames the page with its title, lines and keys", () => {
    expect(drawn().plain()).toEqual([
      "┏━━━━━━━━━━━━━━━━━━━━┓",
      "┃ ALERTES            ┃",
      "┃ RIEN A SIGNALER    ┃",
      "┃ BATTERIE FAIBLE    ┃",
      "┃ PANNE              ┃",
      "┃ F1 AIDE            ┃",
      "┗━━━━━━━━━━━━━━━━━━━━┛",
    ]);
  });

  it("paints the title as a banner and each tone in its colour", () => {
    const [, title, plain, warning, danger] = drawn().colored();
    expect(title).toContain(`\u001b[${banner(84)}m ALERTES`);
    expect(plain).toContain(`\u001b[${foreground(84)}mRIEN`);
    expect(warning).toContain(`\u001b[1;${foreground(215)}mBATTERIE`);
    expect(danger).toContain(`\u001b[1;${foreground(203)}mPANNE`);
  });

  it("paints the questions of the Minitel in yellow, what is typed in cyan and the alerts in pink", () => {
    const lines = [
      { text: "JE PROPOSE", tone: "question" as const },
      { text: "> OUI", tone: "typed" as const },
      { text: "!! TEMPETE", tone: "alert" as const },
    ];
    const [, , question, typed, alert] = drawn(undefined, { ...page, lines }).colored();
    expect(question).toContain(`\u001b[1;${foreground(227)}mJE PROPOSE`);
    expect(typed).toContain(`\u001b[1;${foreground(87)}m> OUI`);
    expect(alert).toContain(`\u001b[1;${foreground(205)}m!! TEMPETE`);
  });

  it("uses the ink of the page", () => {
    expect(drawn(undefined, { ...page, ink: AMBER }).colored()[0]).toContain(foreground(215));
  });

  it("falls back to green for an ink it does not know", () => {
    expect(drawn(undefined, { ...page, ink: "#123456" }).colored()[0]).toContain(foreground(84));
  });

  it("keeps the keys on the bottom line when lines overflow", () => {
    expect(drawn({ x: 0, y: 0, width: 22, height: 5 }).plain().slice(2, 4)).toEqual([
      "┃ RIEN A SIGNALER    ┃",
      "┃ F1 AIDE            ┃",
    ]);
  });

  it("gives the keys' line to the text when there are no keys", () => {
    expect(drawn({ x: 0, y: 0, width: 22, height: 5 }, { ...page, keys: "" }).plain()[3]).toBe("┃ BATTERIE FAIBLE    ┃");
  });

  it("shows only the title in a box too small for lines", () => {
    expect(drawn({ x: 0, y: 0, width: 22, height: 3 }).plain()[1]).toBe("┃ ALERTES            ┃");
  });

  it("writes its label on the bottom edge, away from the corner", () => {
    expect(drawn({ x: 1, y: 1, width: 22, height: 7 }, page, "/alertes").plain()[7]).toBe(" ┗━ /alertes ━━━━━━━━━┛");
  });

  it("shortens long titles and lines to the box", () => {
    const long = { ...page, title: "CHECK-LIST OBJECTIFS DU RAID", lines: ["J1 CARTOGRAPHIER LA DUNE 7"] };
    expect(drawn({ x: 0, y: 0, width: 22, height: 5 }, long).plain().slice(1, 3)).toEqual([
      "┃ CHECK-LIST…        ┃",
      "┃ J1 CARTOGRAPHIER…  ┃",
    ]);
  });
});

describe("bodyRows", () => {
  it("counts the lines left between the title and the keys", () => {
    expect(bodyRows({ x: 0, y: 0, width: 10, height: 7 }, "F1")).toBe(3);
    expect(bodyRows({ x: 0, y: 0, width: 10, height: 7 }, "")).toBe(4);
  });

  it("never counts below zero", () => {
    expect(bodyRows({ x: 0, y: 0, width: 10, height: 3 }, "F1")).toBe(0);
    expect(bodyRows({ x: 0, y: 0, width: 10, height: 2 }, "")).toBe(0);
  });
});
