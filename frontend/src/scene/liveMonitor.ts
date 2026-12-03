import { type CanvasTexture } from "three";
import type { MissionState } from "../game/state";
import { LIVE_PAGES } from "../view/pages";
import { GREEN } from "./palette";
import { createPageTexture, type LiveScreen, paintPage, penOf } from "./screens";

/** A monitor that shows the mission as it stands. */
export interface LiveMonitor {
  readonly name: LiveScreen;
  readonly texture: CanvasTexture;
  /** Repaints the tube when the page of the mission differs from the one shown. */
  update(mission: MissionState): void;
}

/** A live monitor, dark until its first update. */
export function createLiveMonitor(name: LiveScreen, canvas: HTMLCanvasElement): LiveMonitor {
  const texture = createPageTexture({ title: "", ink: GREEN, lines: [], keys: "" }, canvas);
  const pen = penOf(canvas);
  let shown = "";

  return {
    name,
    texture,
    update(mission) {
      const page = LIVE_PAGES[name](mission);
      const text = JSON.stringify(page);
      if (text === shown) {
        return;
      }
      shown = text;
      paintPage(pen, page);
      texture.needsUpdate = true;
    },
  };
}
