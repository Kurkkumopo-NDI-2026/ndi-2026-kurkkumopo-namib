import { describe, expect, it } from "vitest";
import { pressKey, speak, startConversation } from "../mira/conversation";
import { startMission } from "../game/state";
import { SCREEN_PAGES } from "../scene/screens";
import { Canvas } from "./canvas";
import { bodyRows } from "./monitor";
import { minitelPage } from "./minitel";
import { drawWall, WALL } from "./wall";

const opening = SCREEN_PAGES.Screen_Minitel;
const said = ["LIAISON QG ... OK", "MIRA> BONJOUR."];
const conversation = startConversation(said);
const later = 60;

describe("minitelPage", () => {
  it("keeps the title and keys of the Minitel of the cockpit", () => {
    const page = minitelPage(conversation, later, 4);
    expect([page.title, page.ink, page.keys]).toEqual([opening.title, opening.ink, opening.keys]);
  });

  it("shows the last lines that fit, the prompt at the bottom", () => {
    const lines = minitelPage(conversation, later, 3).lines;
    expect(lines).toHaveLength(3);
    expect(lines.at(-2)).toBe(said.at(-1));
    expect(lines.at(-1)).toEqual({ text: expect.stringMatching(/^> _?$/), tone: "typed" });
  });

  it("shows at once what MIRA is still typing, as a command reads the screen only once", () => {
    const talking = speak(conversation, ["JE SUIS MIRA, TON ASSISTANTE."], later);
    expect(minitelPage(talking, later, 3).lines.at(-2)).toBe("MIRA> JE SUIS MIRA, TON ASSISTANTE.");
  });

  it("shows what the explorer is typing", () => {
    const typing = pressKey(conversation, "e", later, startMission(1));
    expect(minitelPage(typing, later, 1).lines[0]).toEqual({ text: expect.stringMatching(/^> E_?$/), tone: "typed" });
  });

  it("shows nothing when no line fits", () => {
    expect(minitelPage(conversation, later, 0).lines).toEqual([]);
  });

  it("fills its place on the wall", () => {
    const box = WALL.Screen_Minitel;
    const canvas = new Canvas(80, 22);
    drawWall(canvas, { Screen_Minitel: minitelPage(conversation, later, bodyRows(box, opening.keys)) });
    const shown = canvas.plain().slice(box.y, box.y + box.height).map((line) => [...line].slice(box.x).join(""));
    expect(shown[1]).toContain("3615 MIRAGE");
    expect(shown[3]).toMatch(/> _?\s*┃$/);
    expect(shown[4]).toContain("MENU + ENTREE");
  });
});
