import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { Canvas } from "./canvas";
import { foreground } from "./monitor";
import { drawSwitchboard } from "./switchboard";

const mission = startMission(1);

function board(state = mission) {
  const canvas = new Canvas(80, 4);
  drawSwitchboard(canvas, { x: 0, y: 0, width: 80, height: 4 }, state);
  return canvas;
}

describe("drawSwitchboard", () => {
  it("lists the camp on the left and the machines on the right, by what to type", () => {
    const lines = board().plain();
    expect(lines.map((line) => line.slice(2, 12).trim())).toEqual(["eco", "abri", "groupe", "reparer"]);
    expect(lines.map((line) => line.slice(42, 52).trim())).toEqual(["mule", "eclaireur", "drone1", "drone2"]);
  });

  it("says what each control acts on and what a press would do", () => {
    const [mule] = board().plain().map((line) => line.slice(40));
    expect(mule).toMatch(/^● mule {6}Mule QrX16 · (lancer|rappeler)$/);
  });

  it("lights each lamp in its colour", () => {
    const lines = board().colored();
    expect(lines[0]).toContain(`\u001b[1;${foreground(240)}m●`);
    expect(lines[0]).toContain(`\u001b[1;${foreground(84)}m●`);
  });

  it("follows the mission: a machine down shows red", () => {
    const broken = { ...mission, machines: { ...mission.machines, mule: { ...mission.machines.mule, status: "down" as const } } };
    expect(board(broken).colored()[0]).toContain(`\u001b[1;${foreground(203)}m●`);
  });

  it("stays within its width", () => {
    expect(board().plain().every((line) => [...line].length <= 80)).toBe(true);
  });
});
