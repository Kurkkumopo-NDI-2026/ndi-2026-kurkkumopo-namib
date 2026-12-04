import { describe, expect, it } from "vitest";
import {
  createPageTexture,
  LIVE_SCREENS,
  PAGE_SIZE,
  paintPage,
  type Pen,
  SCREEN_LABELS,
  SCREEN_NAMES,
  SCREEN_PAGES,
} from "./screens";
import { AMBER, CYAN, GREEN, PINK, RED, YELLOW } from "./palette";

interface Stroke {
  readonly text: string;
  readonly y: number;
  readonly colour: unknown;
}

function fakePen(): { pen: Pen; texts: Stroke[]; rects: number[][] } {
  const texts: Stroke[] = [];
  const rects: number[][] = [];
  const pen: Pen = {
    fillStyle: "",
    font: "",
    textBaseline: "alphabetic",
    fillRect: (...rect: number[]) => {
      rects.push(rect);
    },
    fillText: (text: string, _x: number, y: number) => {
      texts.push({ text, y, colour: pen.fillStyle });
    },
  };
  return { pen, texts, rects };
}

describe("screen labels", () => {
  it("names every monitor", () => {
    expect(Object.keys(SCREEN_LABELS).sort()).toEqual([...SCREEN_NAMES].sort());
    expect(new Set(Object.values(SCREEN_LABELS)).size).toBe(SCREEN_NAMES.length);
  });
});

describe("screen pages", () => {
  it("shows the mission as pages on every monitor but the drone feed, the Minitel and the map", () => {
    const others = SCREEN_NAMES.filter((name) => !(LIVE_SCREENS as readonly string[]).includes(name));
    expect(others).toEqual(["Screen_Drone", "Screen_Minitel", "Screen_Map"]);
  });

  it("keeps every line of the Minitel page short enough for the tube", () => {
    const page = SCREEN_PAGES.Screen_Minitel;
    for (const line of [page.title, page.keys, ...page.lines]) {
      expect(line.length).toBeLessThanOrEqual(44);
    }
    expect(page.lines.length).toBeLessThanOrEqual(11);
  });
});

describe("paintPage", () => {
  it("clears the tube before drawing", () => {
    const { pen, rects } = fakePen();
    paintPage(pen, SCREEN_PAGES.Screen_Minitel);
    expect(rects[0]).toEqual([0, 0, PAGE_SIZE.width, PAGE_SIZE.height]);
  });

  it("writes the title in reverse video, then the lines in the page ink", () => {
    const { pen, texts } = fakePen();
    const page = { ...SCREEN_PAGES.Screen_Minitel, lines: ["LIAISON QG ... OK", "MIRA> BONJOUR."] };
    paintPage(pen, page);
    expect(SCREEN_PAGES.Screen_Minitel.lines).toEqual([]);
    expect(texts[0].text).toBe(page.title);
    expect(texts[0].colour).not.toBe(page.ink);
    expect(texts[1]).toMatchObject({ text: page.lines[0], colour: page.ink });
    expect(texts.map((stroke) => stroke.text)).toEqual([page.title, ...page.lines, page.keys]);
  });

  it("writes a warning in amber and a danger in red, then the keys in the page ink", () => {
    const { pen, texts } = fakePen();
    const lines = ["CALME", { text: "PANNEAUX ENSABLES", tone: "warning" as const }, { text: "EN PANNE", tone: "danger" as const }];
    paintPage(pen, { title: "ALERTES", ink: GREEN, lines, keys: "1 2 3" });
    expect(texts.slice(1).map(({ text, colour }) => [text, colour])).toEqual([
      ["CALME", GREEN],
      ["PANNEAUX ENSABLES", AMBER],
      ["EN PANNE", RED],
      ["1 2 3", GREEN],
    ]);
  });

  it("writes a question of MIRA in yellow, what the explorer typed in cyan and an alert in pink", () => {
    const { pen, texts } = fakePen();
    const lines = [
      { text: "JE PROPOSE : RAPPELER LA MULE.", tone: "question" as const },
      { text: "> OUI", tone: "typed" as const },
      { text: "!! TEMPETE DE SABLE", tone: "alert" as const },
    ];
    paintPage(pen, { title: "MINITEL", ink: GREEN, lines, keys: "" });
    expect(texts.slice(1, 4).map(({ colour }) => colour)).toEqual([YELLOW, CYAN, PINK]);
  });

  it("writes a banner big across the middle of the tube, in pink, over the rest", () => {
    const { pen, texts } = fakePen();
    paintPage(pen, { ...SCREEN_PAGES.Screen_Minitel, banner: "ALERTE" });
    const banner = texts.at(-1)!;
    expect(banner).toMatchObject({ text: "ALERTE", colour: PINK });
    expect(banner.y).toBeGreaterThan(PAGE_SIZE.height / 4);
    expect(banner.y).toBeLessThan(PAGE_SIZE.height / 2);
    expect(pen.font).toBe("bold 96px monospace");
  });

  it("writes no banner when it is empty", () => {
    const { pen, texts } = fakePen();
    paintPage(pen, { ...SCREEN_PAGES.Screen_Minitel, banner: "" });
    expect(texts.at(-1)?.text).toBe(SCREEN_PAGES.Screen_Minitel.keys);
  });

  it("stacks lines downwards and keeps the keys at the bottom", () => {
    const { pen, texts } = fakePen();
    paintPage(pen, SCREEN_PAGES.Screen_Minitel);
    const ys = texts.map((stroke) => stroke.y);
    expect([...ys].sort((a, b) => a - b)).toEqual(ys);
    expect(ys.at(-1)).toBeLessThan(PAGE_SIZE.height);
  });
});

describe("createPageTexture", () => {
  function fakeCanvas(pen: Pen | null): HTMLCanvasElement {
    return { width: 0, height: 0, getContext: () => pen } as unknown as HTMLCanvasElement;
  }

  it("paints the page on a canvas of the tube size", () => {
    const { pen, texts } = fakePen();
    const canvas = fakeCanvas(pen);
    const texture = createPageTexture(SCREEN_PAGES.Screen_Minitel, canvas);
    expect(texture.image).toBe(canvas);
    expect([canvas.width, canvas.height]).toEqual([PAGE_SIZE.width, PAGE_SIZE.height]);
    expect(texts[0].text).toBe(SCREEN_PAGES.Screen_Minitel.title);
  });

  it("fails clearly when the browser cannot draw", () => {
    expect(() => createPageTexture(SCREEN_PAGES.Screen_Minitel, fakeCanvas(null))).toThrow("not available");
  });
});
