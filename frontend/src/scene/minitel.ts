import { type CanvasTexture } from "three";
import type { MissionState } from "../game/state";
import { isMinitelKey, pressKey, screenLines, startConversation, tick } from "../mira/conversation";
import { createPageTexture, paintPage, penOf, SCREEN_PAGES } from "./screens";

/** The Minitel of the desk, where the explorer talks with MIRA. */
export interface Minitel {
  readonly texture: CanvasTexture;
  /** A key pressed at a time, in seconds, with the mission as it stands. False when the Minitel has no use for it. */
  press(key: string, seconds: number, mission: MissionState): boolean;
  /** Lets MIRA speak at a time, in seconds, and repaints the tube when its text changed. */
  update(seconds: number): void;
}

export function createMinitel(canvas: HTMLCanvasElement): Minitel {
  const page = SCREEN_PAGES.Screen_Minitel;
  const texture = createPageTexture(page, canvas);
  const pen = penOf(canvas);
  let conversation = startConversation(page.lines);
  let shown = page.lines.join("\n");

  return {
    texture,
    press(key, seconds, mission) {
      if (!isMinitelKey(key)) {
        return false;
      }
      conversation = pressKey(conversation, key, seconds, mission);
      return true;
    },
    update(seconds) {
      conversation = tick(conversation, seconds);
      const lines = screenLines(conversation, seconds);
      const text = lines.join("\n");
      if (text === shown) {
        return;
      }
      shown = text;
      paintPage(pen, { ...page, lines });
      texture.needsUpdate = true;
    },
  };
}
