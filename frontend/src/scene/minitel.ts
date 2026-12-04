import { type CanvasTexture } from "three";
import type { MissionState } from "../game/state";
import {
  alarm,
  bannerOf,
  handOver,
  hush,
  isMinitelKey,
  isOpenQuestion,
  pressKey,
  screenRows,
  speak,
  startConversation,
  tick,
} from "../mira/conversation";
import { createPageTexture, paintPage, penOf, SCREEN_PAGES, type Tone } from "./screens";

/** The Minitel of the desk, where the explorer talks with MIRA. */
export interface Minitel {
  readonly texture: CanvasTexture;
  /** A key pressed at a time, in seconds, with the mission as it stands. False when the Minitel has no use for it. */
  press(key: string, seconds: number, mission: MissionState): boolean;
  /** MIRA writes sentences, uppercase without accents, from a time on, in seconds, in a tone or the page ink. */
  say(sentences: readonly string[], seconds: number, tone?: Tone): void;
  /** MIRA stops short at a time, in seconds: what she has not finished typing is dropped. */
  hush(seconds: number): void;
  /** An alert takes the whole tube from a time on, in seconds: it is wiped, ALERTE blinks, then MIRA writes them. */
  alert(sentences: readonly string[], seconds: number): void;
  /**
   * Lets MIRA speak at a time, in seconds, and repaints the tube when it changed. While `quiet`, a question waits for
   * its answer: she keeps her vigilance check for later.
   */
  update(seconds: number, quiet?: boolean): void;
}

/**
 * Every message the explorer sends goes to `onSend`, trimmed, with whether it was claimed: `claims` is offered every
 * message out of a vigilance check, told whether MIRA has a scripted answer for it, and returns true to answer it
 * itself later, through `say`.
 */
export function createMinitel(
  canvas: HTMLCanvasElement,
  onSend: (text: string, claimed: boolean) => void,
  claims?: (text: string, scripted: boolean) => boolean,
): Minitel {
  const page = SCREEN_PAGES.Screen_Minitel;
  const texture = createPageTexture(page, canvas);
  const pen = penOf(canvas);
  let conversation = startConversation(page.lines);
  let shown = JSON.stringify([page.lines, ""]);

  return {
    texture,
    press(key, seconds, mission) {
      if (!isMinitelKey(key)) {
        return false;
      }
      const message = conversation.draft.trim();
      const sent = key === "Enter" && message !== "";
      // A message MIRA answers by her script, a number among them, may still answer the question shown.
      const claimed =
        sent && conversation.check === null && claims?.(message, !isOpenQuestion(conversation)) === true;
      conversation = claimed ? handOver(conversation, seconds) : pressKey(conversation, key, seconds, mission);
      if (sent) {
        onSend(message, claimed);
      }
      return true;
    },
    hush(seconds) {
      conversation = hush(conversation, seconds);
    },
    say(sentences, seconds, tone) {
      conversation = speak(conversation, sentences, seconds, tone);
    },
    alert(sentences, seconds) {
      conversation = alarm(conversation, sentences, seconds);
    },
    update(seconds, quiet = false) {
      conversation = quiet ? conversation : tick(conversation, seconds);
      const lines = screenRows(conversation, seconds);
      const banner = bannerOf(conversation, seconds);
      const text = JSON.stringify([lines, banner]);
      if (text === shown) {
        return;
      }
      shown = text;
      paintPage(pen, { ...page, lines, banner });
      texture.needsUpdate = true;
    },
  };
}
