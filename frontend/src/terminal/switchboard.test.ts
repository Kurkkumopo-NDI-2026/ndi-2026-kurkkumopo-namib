import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { CONTROLS } from "../scene/controlLayout";
import { Canvas } from "./canvas";
import { foreground } from "./monitor";
import { drawSwitchboard, SWITCHBOARD_ROWS } from "./switchboard";

const mission = startMission(1);

function board(state = mission) {
  const canvas = new Canvas(80, SWITCHBOARD_ROWS);
  drawSwitchboard(canvas, { x: 0, y: 0, width: 80, height: SWITCHBOARD_ROWS }, state);
  return canvas;
}

describe("drawSwitchboard", () => {
  it("lists every control on its own line, by what to type", () => {
    const lines = board().plain();
    expect(lines[0]).toMatch(/^ {2}COMMANDE {4}ÉLÉMENT {13}SI ON L'ACTIONNE/);
    expect(lines.slice(1, 1 + CONTROLS.length).map((line) => line.slice(2, 14).trim())).toEqual([
      "eco",
      "abri",
      "groupe",
      "reparer",
      "mule",
      "eclaireur",
      "drone1",
      "drone2",
    ]);
  });

  it("says in full what each control acts on and what a press would do", () => {
    const abri = board().plain()[2];
    expect(abri).toMatch(/^● abri {8}Abri tempête {8}(replier|redéployer) les panneaux/);
    expect(abri).not.toContain("…");
  });

  it("explains its lamps under the list", () => {
    expect(board().plain()[SWITCHBOARD_ROWS - 1]).toBe("● en marche   ● à surveiller   ● en panne   ● à l'arrêt");
  });

  it("lights each lamp in its colour", () => {
    const lines = board().colored();
    expect(lines[1]).toContain(`\u001b[1;${foreground(240)}m●`);
    expect(lines[2]).toContain(`\u001b[1;${foreground(84)}m●`);
  });

  it("follows the mission: a machine down shows red", () => {
    const broken = { ...mission, machines: { ...mission.machines, mule: { ...mission.machines.mule, status: "down" as const } } };
    expect(board(broken).colored()[5]).toContain(`\u001b[1;${foreground(203)}m●`);
  });

  it("stays within its width", () => {
    expect(board().plain().every((line) => [...line].length <= 80)).toBe(true);
  });
});
