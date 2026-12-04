import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import { hudReadouts } from "../view/hud";
import { Canvas } from "./canvas";
import { foreground } from "./monitor";
import { drawVisor } from "./visor";

const readouts = {
  day: "Jour 1 / 4 · Désert du Namib",
  clock: "05:50",
  air: "24 °C",
  ground: "27 °C",
  wind: "11 km/h",
  humidity: "28 %",
  mule: "Au camp",
  scout: "Ronde",
  drone: "Cartographie",
};

function visor(shown = readouts) {
  const canvas = new Canvas(80, 2);
  drawVisor(canvas, shown);
  return canvas;
}

describe("drawVisor", () => {
  it("lays the day, clock and weather on the first line", () => {
    expect(visor().plain()[0]).toBe(
      " JOUR 1 / 4 · DÉSERT DU NAMIB         05:50                AIR 24 °C  SOL 27 °C",
    );
  });

  it("lays each robot and the wind on the second line", () => {
    expect(visor().plain()[1]).toBe(
      " QRX16 AU CAMP  CH2019 RONDE  DRONE CARTOGRAPHIE       VENT 11 KM/H  HYGRO 28 %",
    );
  });

  it("shortens what the robots do when the line runs out of room", () => {
    const busy = { ...readouts, mule: "Au travail", scout: "Cartographie", wind: "100 km/h", humidity: "100 %" };
    const [, line] = visor(busy).plain();
    expect(line).toBe(" QRX16 AU TRAVA…  CH2019 CARTOGRA…  DRONE CARTOGRA…  VENT 100 KM/H  HYGRO 100 %");
  });

  it("dims the labels and lights the values", () => {
    const [first] = visor().colored();
    expect(first).toContain(`\u001b[${foreground(66)}mAIR `);
    expect(first).toContain(`\u001b[1;${foreground(117)}m24 °C`);
    expect(first).toContain(`\u001b[1;${foreground(159)}m05:50`);
  });

  it("fits the readouts of a real mission in 80 columns", () => {
    expect(visor(hudReadouts(startMission(1))).plain().every((line) => [...line].length <= 80)).toBe(true);
  });
});
