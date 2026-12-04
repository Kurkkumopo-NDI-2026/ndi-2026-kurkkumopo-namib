import { type Conversation, screenLines } from "../mira/conversation";
import { SCREEN_PAGES, type ScreenPage } from "../scene/screens";

export function minitelPage(conversation: Conversation, now: number, rows: number): ScreenPage {
  const lines = screenLines(conversation, now);
  return { ...SCREEN_PAGES.Screen_Minitel, lines: lines.slice(Math.max(0, lines.length - rows)) };
}
