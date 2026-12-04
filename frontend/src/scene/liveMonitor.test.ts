import { describe, expect, it } from "vitest";
import { openCrisis } from "../game/decisions";
import { startMission } from "../game/state";
import { createLiveMonitor } from "./liveMonitor";
import type { Pen } from "./screens";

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

const mission = startMission(2019);

describe("createLiveMonitor", () => {
  it("stays dark until the first update", () => {
    const { canvas, texts } = fakeCanvas();
    const monitor = createLiveMonitor("Screen_Checklist", canvas);
    expect(monitor.name).toBe("Screen_Checklist");
    expect(monitor.texture.image).toBe(canvas);
    expect(texts).toEqual(["", ""]);
  });

  it("paints the page of the mission, and again only when its text changes", () => {
    const { canvas, texts } = fakeCanvas();
    const monitor = createLiveMonitor("Screen_Metrics", canvas);
    const version = monitor.texture.version;
    monitor.update(mission);
    expect(texts).toContain("COCKPIT  STEPHANE ET RESERVES");
    expect(monitor.texture.version).toBe(version + 1);
    const painted = texts.length;
    monitor.update({ ...mission, minute: mission.minute + 1 });
    expect(texts).toHaveLength(painted);
    monitor.update({ ...mission, resources: { ...mission.resources, water: 11 } });
    expect(texts).toContain("  EAU                 11.0 L");
    expect(monitor.texture.version).toBe(version + 2);
  });

  it("counts a crisis down by whole seconds", () => {
    const { canvas, texts } = fakeCanvas();
    const monitor = createLiveMonitor("Screen_Alerts", canvas);
    const storm = openCrisis(mission, "sandstorm");
    const at = (secondsLeft: number) => ({ ...storm, crises: [{ ...storm.crises[0], secondsLeft }] });
    monitor.update(at(30));
    monitor.update(at(29.4));
    const version = monitor.texture.version;
    monitor.update(at(29));
    expect(texts.filter((text) => text === "DECISION DANS 30 S, CONSEIL MIRA : 1")).toHaveLength(1);
    expect(texts).toContain("DECISION DANS 29 S, CONSEIL MIRA : 1");
    expect(monitor.texture.version).toBe(version + 1);
  });
});
