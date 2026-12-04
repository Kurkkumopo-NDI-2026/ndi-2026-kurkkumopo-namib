import { type CanvasTexture } from "three";
import type { MissionState } from "../game/state";
import {
  handOver,
  hush,
  isMinitelKey,
  isOpenQuestion,
  pressKey,
  screenLines,
  speak,
  startConversation,
  tick,
} from "../mira/conversation";
import { createPageTexture, paintPage, penOf, SCREEN_PAGES } from "./screens";

/** The Minitel of the desk, where the explorer talks with MIRA. */
export interface Minitel {
  readonly texture: CanvasTexture;
  /** A key pressed at a time, in seconds, with the mission as it stands. False when the Minitel has no use for it. */
  press(key: string, seconds: number, mission: MissionState): boolean;
  /** MIRA writes sentences, uppercase without accents, from a time on, in seconds. */
  say(sentences: readonly string[], seconds: number): void;
  /** MIRA stops short at a time, in seconds: what she has not finished typing is dropped. */
  hush(seconds: number): void;
  /** Lets MIRA speak at a time, in seconds, and repaints the tube when its text changed. */
  update(seconds: number): void;
}

/**
 * Every message the explorer sends goes to `onSend`, trimmed, with whether it was claimed: `claims` is offered the
 * questions MIRA has no scripted answer for, and returns true to answer them itself later, through `say`.
 */
export function createMinitel(
  canvas: HTMLCanvasElement,
  onSend: (text: string, claimed: boolean) => void,
  claims?: (text: string) => boolean,
): Minitel {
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
      const message = conversation.draft.trim();
      const sent = key === "Enter" && message !== "";
      const claimed = sent && isOpenQuestion(conversation) && claims?.(message) === true;
      conversation = claimed ? handOver(conversation, seconds) : pressKey(conversation, key, seconds, mission);
      if (sent) {
        onSend(message, claimed);
      }
      return true;
    },
    hush(seconds) {
      conversation = hush(conversation, seconds);
    },
    say(sentences, seconds) {
      conversation = speak(conversation, sentences, seconds);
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
