import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { createMinitel } from "./minitel";
import { type Pen, SCREEN_PAGES } from "./screens";

function fakeCanvas() {
  const texts: string[] = [];
  const pen: Pen = {
    fillStyle: "",
    font: "",
    textBaseline: "alphabetic",
    fillRect: () => undefined,
    fillText: (text: string) => {
      texts.push(text);
    },
  };
  const canvas = { width: 0, height: 0, getContext: () => pen } as unknown as HTMLCanvasElement;
  return { canvas, texts };
}

/** Text of the last paint of the tube, between the title and the keys. */
function lastPaint(texts: string[]): string[] {
  const start = texts.lastIndexOf(SCREEN_PAGES.Screen_Minitel.title);
  return texts.slice(start + 1, -1);
}

describe("createMinitel", () => {
  it("shows the opening page until the first frame", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    expect(minitel.texture.image).toBe(canvas);
    expect(lastPaint(texts)).toEqual(SCREEN_PAGES.Screen_Minitel.lines);
  });

  it("types the conversation out and repaints only when the text changes", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    const version = minitel.texture.version;
    minitel.update(10);
    expect(lastPaint(texts).at(-1)).toBe("> _");
    expect(minitel.texture.version).toBe(version + 1);
    const painted = texts.length;
    minitel.update(10.1);
    expect(texts).toHaveLength(painted);
    expect(minitel.texture.version).toBe(version + 1);
  });

  it("takes the keys of a message and answers it", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    const mission = { ...startMission(2019), minute: 305 };
    expect([..."meteo", "Enter"].every((key) => minitel.press(key, 10, mission))).toBe(true);
    minitel.update(20);
    expect(lastPaint(texts).join(" ")).toContain("MIRA> 05:05 AIR");
  });

  it("tells each message sent, and nothing for an empty one", () => {
    const sent: string[] = [];
    const minitel = createMinitel(fakeCanvas().canvas, (text) => sent.push(text));
    const mission = startMission(2019);
    for (const key of ["Enter", " ", "Enter", ..."etat ", "Enter"]) {
      minitel.press(key, 10, mission);
    }
    expect(sent).toEqual(["ETAT"]);
  });

  it("writes what MIRA says unprompted", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.say(["JE SUIS MIRA."], 0);
    minitel.update(20);
    expect(lastPaint(texts)).toContain("MIRA> JE SUIS MIRA.");
  });

  it("stops short, dropping what MIRA has not finished typing", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.say(["JE SUIS MIRA."], 0);
    minitel.hush(0.1);
    minitel.update(20);
    expect(lastPaint(texts)).not.toContain("MIRA> JE SUIS MIRA.");
  });

  it("leaves the other keys alone", () => {
    const minitel = createMinitel(fakeCanvas().canvas, () => undefined);
    expect(minitel.press("Tab", 10, startMission(2019))).toBe(false);
  });

  it("asks unprompted whether the explorer is still there", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.update(45);
    minitel.update(50);
    expect(lastPaint(texts).join(" ")).toContain("TOUJOURS LA ?");
  });

  it("hands the open questions to whoever claims them, and answers the others itself", () => {
    const { canvas, texts } = fakeCanvas();
    const sent: [string, boolean][] = [];
    const offered: string[] = [];
    const claims = (text: string) => {
      offered.push(text);
      return text.startsWith("QUE");
    };
    const minitel = createMinitel(canvas, (text, claimed) => sent.push([text, claimed]), claims);
    const mission = startMission(2019);
    for (const key of [..."que faire", "Enter", ..."bof", "Enter", ..."etat", "Enter"]) {
      minitel.press(key, 10, mission);
    }
    minitel.update(60);
    expect(offered).toEqual(["QUE FAIRE", "BOF"]);
    expect(sent).toEqual([
      ["QUE FAIRE", true],
      ["BOF", false],
      ["ETAT", false],
    ]);
    const tube = lastPaint(texts).join(" ");
    expect(tube).toContain("> BOF MIRA> JE N'AI PAS COMPRIS.");
  });

  it("answers every question itself when nothing claims them", () => {
    const sent: [string, boolean][] = [];
    const minitel = createMinitel(fakeCanvas().canvas, (text, claimed) => sent.push([text, claimed]));
    for (const key of [..."que faire", "Enter"]) {
      minitel.press(key, 10, startMission(2019));
    }
    expect(sent).toEqual([["QUE FAIRE", false]]);
  });
});
