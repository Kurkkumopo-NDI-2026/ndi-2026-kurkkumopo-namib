import { describe, expect, it } from "vitest";
import type { FeedText } from "../scene/feedOverlay";
import { startMission } from "../game/state";
import { feedKeys, feedStatus, feedTitle, telemetry } from "../view/feed";
import { Canvas } from "./canvas";
import { drawFeedText } from "./feed";

const BOX = { x: 0, y: 0, width: 40, height: 10 };
const TEXT: FeedText = {
  title: "CAMERA DU MAT · CAMP",
  status: "VUE FIXE DU CAMP",
  notes: ["BATTERIE 30 %"],
  keys: ["1 MAT  2 DRONE 1", "G ALLER · X STOP"],
  readings: ["MODE JOUR", "CAP 000 N"],
  menu: [],
};

function feed(text: FeedText = TEXT, box = BOX) {
  const canvas = new Canvas(box.x + box.width, box.y + box.height);
  drawFeedText(canvas, box, text);
  return canvas;
}

describe("drawFeedText", () => {
  it("puts the title and the status on the first two lines", () => {
    const [title, status] = feed().plain();
    expect(title).toBe(" CAMERA DU MAT · CAMP");
    expect(status).toBe(" VUE FIXE DU CAMP");
  });

  it("puts the keys on the last lines", () => {
    expect(feed().plain().slice(-2)).toEqual([" 1 MAT  2 DRONE 1", " G ALLER · X STOP"]);
  });

  it("lays the readings on the right and the notes on the left, under the status", () => {
    const lines = feed().plain();
    expect(lines[2]).toBe(" BATTERIE 30 %                MODE JOUR");
    expect(lines[3]).toBe("                              CAP 000 N");
  });

  it("opens the menu in the middle of the view", () => {
    const lines = feed({ ...TEXT, menu: ["1 DUNE 7", "2 CAMP"] }).plain();
    expect(lines[4]).toBe("                1 DUNE 7");
    expect(lines[5]).toContain("                2 CAMP");
  });

  it("keeps the menu under the status in a short view", () => {
    const lines = feed({ ...TEXT, notes: [], keys: [], menu: ["A", "B", "C", "D"] }, { x: 0, y: 0, width: 40, height: 5 }).plain();
    expect(lines[2].trim().startsWith("A")).toBe(true);
  });

  it("paints its texts in amber on a dark backing", () => {
    expect(feed().colored()[0]).toContain("\u001b[1;38;5;215;48;5;232m CAMERA");
  });

  it("shortens what would not fit", () => {
    const lines = feed({ ...TEXT, title: "CAMERA DRONE 1 · EN VOL VERS LA DUNE 7 POUR LA CARTOGRAPHIER" }).plain();
    expect([...lines[0]].length).toBeLessThanOrEqual(40);
    expect(lines[0].endsWith("…")).toBe(true);
  });

  it("draws the texts of a real feed inside its box", () => {
    const mission = startMission(1);
    const text: FeedText = {
      title: feedTitle(mission, "mast", "CAMP", false),
      status: feedStatus(mission, "mast", false),
      notes: [],
      keys: feedKeys("mast", "JOUR", false),
      readings: telemetry({ vision: "JOUR", battery: null, heading: 0, speed: 0, height: 8 }),
      menu: [],
    };
    const lines = feed(text, { x: 0, y: 0, width: 78, height: 15 }).plain();
    expect(lines[0]).toContain("CAMERA DU MAT");
    expect(lines.every((line) => [...line].length <= 78)).toBe(true);
  });
});
