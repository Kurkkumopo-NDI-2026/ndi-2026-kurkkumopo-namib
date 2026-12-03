import { minitelText, reply, type Topic } from "./reply";

/** Widest line the tube shows. */
export const COLUMNS = 44;
/** Lines of conversation shown above the prompt. */
export const ROWS = 10;

const CHARS_PER_SECOND = 40;
const BLINKS_PER_SECOND = 2;
const PROMPT = "> ";
const CURSOR = "_";
const MIRA = "MIRA> ";
const MAX_DRAFT = COLUMNS - PROMPT.length - CURSOR.length;

/** A line of the conversation, typed out from a time on, in seconds. */
export interface Line {
  readonly text: string;
  readonly from: number;
}

export interface Conversation {
  readonly lines: readonly Line[];
  /** What the explorer is typing. */
  readonly draft: string;
  /** Subject of the last advice of MIRA. */
  readonly topic: Topic | null;
}

/** Splits a text into lines of the tube, at spaces, the next lines indented. */
export function wrap(text: string, indent: number): string[] {
  const rows: string[] = [];
  let row = "";
  for (const word of text.split(" ")) {
    if (row !== "" && row.length + 1 + word.length > COLUMNS) {
      rows.push(row);
      row = " ".repeat(indent) + word;
    } else {
      row = row === "" ? word : `${row} ${word}`;
    }
  }
  return [...rows, row];
}

function typingTime(text: string): number {
  return text.length / CHARS_PER_SECOND;
}

/** When MIRA is done typing, or `-Infinity` when she never typed. */
function quietFrom(lines: readonly Line[]): number {
  const last = lines.at(-1);
  return last ? last.from + typingTime(last.text) : -Infinity;
}

/** Queues sentences of MIRA, typed out one character after another once she is done with the previous ones. */
function say(lines: readonly Line[], sentences: readonly string[], now: number): Line[] {
  const said = [...lines];
  for (const text of sentences.flatMap((sentence) => wrap(sentence, MIRA.length))) {
    said.push({ text, from: Math.max(now, quietFrom(said)) });
  }
  return said;
}

/** Writes what the explorer sent, all at once. */
function echo(lines: readonly Line[], text: string, now: number): Line[] {
  const line = PROMPT + text;
  return [...lines, { text: line, from: Math.max(now, quietFrom(lines)) - typingTime(line) }];
}

/** The conversation as the Minitel opens, its first lines typed out from the start. */
export function startConversation(opening: readonly string[]): Conversation {
  return { lines: say([], opening, 0), draft: "", topic: null };
}

/** Keys the Minitel uses: printable characters, Backspace and Enter. */
export function isMinitelKey(key: string): boolean {
  return key.length === 1 || key === "Backspace" || key === "Enter";
}

function send(state: Conversation, now: number, minute: number): Conversation {
  const input = state.draft.trim();
  if (input === "") {
    return state;
  }
  const answer = reply(input, { minute, topic: state.topic });
  const lines = say(
    echo(state.lines, input, now),
    answer.lines.map((line) => MIRA + line),
    now,
  );
  return { lines, draft: "", topic: answer.topic };
}

/** A Minitel key pressed at a time, in seconds, and a minute of the mission clock. */
export function pressKey(state: Conversation, key: string, now: number, minute: number): Conversation {
  if (key === "Enter") {
    return send(state, now, minute);
  }
  const draft = key === "Backspace" ? state.draft.slice(0, -1) : (state.draft + minitelText(key)).slice(0, MAX_DRAFT);
  return { ...state, draft };
}

/** The last lines typed so far, then the prompt with its blinking cursor. */
export function screenLines(state: Conversation, now: number): string[] {
  const shown = state.lines
    .filter((line) => line.from <= now)
    .map((line) => line.text.slice(0, Math.floor((now - line.from) * CHARS_PER_SECOND)));
  const cursor = Math.floor(now * BLINKS_PER_SECOND) % 2 === 0 ? CURSOR : "";
  return [...shown.slice(-ROWS), PROMPT + state.draft + cursor];
}
