import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { createMinitel } from "./minitel";
import { CYAN, PINK, YELLOW } from "./palette";
import { type Pen, SCREEN_PAGES } from "./screens";

function fakeCanvas() {
  const texts: string[] = [];
  /** The ink of each text, by the text. */
  const inks = new Map<string, unknown>();
  const pen: Pen = {
    fillStyle: "",
    font: "",
    textBaseline: "alphabetic",
    fillRect: () => undefined,
    fillText: (text: string) => {
      texts.push(text);
      inks.set(text, pen.fillStyle);
    },
  };
  const canvas = { width: 0, height: 0, getContext: () => pen } as unknown as HTMLCanvasElement;
  return { canvas, texts, inks };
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

  it("writes MIRA's questions, what the explorer types and the alerts each in its ink", () => {
    const { canvas, inks } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.say(["JE PROPOSE : RAPPELER LA MULE."], 0, "question");
    minitel.press("o", 1, startMission(2019));
    minitel.update(20);
    expect(inks.get("MIRA> JE PROPOSE : RAPPELER LA MULE.")).toBe(YELLOW);
    expect([...inks].find(([text]) => text.startsWith("> O"))?.[1]).toBe(CYAN);
  });

  it("wipes the tube for an alert, blinks ALERTE, then writes it in pink", () => {
    const { canvas, texts, inks } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.say(["JE SUIS MIRA."], 0);
    minitel.update(10);
    minitel.alert(["!! TEMPETE DE SABLE"], 10);
    minitel.update(10);
    expect(texts.at(-1)).toBe("ALERTE");
    expect(inks.get("ALERTE")).toBe(PINK);
    minitel.update(20);
    expect(lastPaint(texts)).toEqual(["MIRA> !! TEMPETE DE SABLE", expect.stringMatching(/^> _?$/)]);
    expect(inks.get("MIRA> !! TEMPETE DE SABLE")).toBe(PINK);
  });

  it("keeps the vigilance check for later while a question waits, then asks it", () => {
    const { canvas, texts } = fakeCanvas();
    const minitel = createMinitel(canvas, () => undefined);
    minitel.update(45, true);
    minitel.update(50, true);
    expect(lastPaint(texts).join(" ")).not.toContain("TOUJOURS LA ?");
    minitel.update(51);
    minitel.update(56);
    expect(lastPaint(texts).join(" ")).toContain("TOUJOURS LA ?");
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

  it("offers every message to whoever claims them, told which ones MIRA answers by her script", () => {
    const { canvas, texts } = fakeCanvas();
    const sent: [string, boolean][] = [];
    const offered: [string, boolean][] = [];
    const claims = (text: string, scripted: boolean) => {
      offered.push([text, scripted]);
      return text.startsWith("QUE") || text === "1";
    };
    const minitel = createMinitel(canvas, (text, claimed) => sent.push([text, claimed]), claims);
    const mission = startMission(2019);
    for (const key of [..."que faire", "Enter", ..."bof", "Enter", ..."etat", "Enter", "1", "Enter"]) {
      minitel.press(key, 10, mission);
    }
    minitel.update(60);
    expect(offered).toEqual([
      ["QUE FAIRE", false],
      ["BOF", false],
      ["ETAT", true],
      ["1", true],
    ]);
    expect(sent).toEqual([
      ["QUE FAIRE", true],
      ["BOF", false],
      ["ETAT", false],
      ["1", true],
    ]);
    const tube = lastPaint(texts).join(" ");
    expect(tube).toContain("MIRA> JE N'AI PAS COMPRIS.");
    expect(tube).toContain("> 1 ");
    expect(tube).not.toContain("AUCUNE CRISE");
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
