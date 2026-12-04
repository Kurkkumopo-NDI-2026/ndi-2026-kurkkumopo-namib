import { type Conversation, screenRows } from "../mira/conversation";
import { SCREEN_PAGES, type ScreenPage } from "../scene/screens";

export function minitelPage(conversation: Conversation, now: number, rows: number): ScreenPage {
  const lines = screenRows(conversation, now);
  return { ...SCREEN_PAGES.Screen_Minitel, lines: lines.slice(Math.max(0, lines.length - rows)) };
}
