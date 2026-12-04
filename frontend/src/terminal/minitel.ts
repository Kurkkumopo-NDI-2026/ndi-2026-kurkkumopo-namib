import { type Conversation, screenRows } from "../mira/conversation";
import { SCREEN_PAGES, type ScreenPage } from "../scene/screens";

function saidBy(conversation: Conversation, now: number): number {
  return Math.max(now, ...conversation.lines.map(({ from, text }) => from + text.length));
}

export function minitelPage(conversation: Conversation, now: number, rows: number): ScreenPage {
  const lines = screenRows(conversation, saidBy(conversation, now));
  return { ...SCREEN_PAGES.Screen_Minitel, lines: lines.slice(Math.max(0, lines.length - rows)) };
}
