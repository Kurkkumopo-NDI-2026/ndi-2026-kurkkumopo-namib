import type { MissionState } from "../game/state";
import { isFreeQuestion, type MiraReply, minitelText, reply, type Topic } from "./reply";

/** Widest line the tube shows. */
export const COLUMNS = 44;
/** Lines of conversation shown above the prompt. */
export const ROWS = 10;

const CHARS_PER_SECOND = 40;
const BLINKS_PER_SECOND = 2;
const PROMPT = "> ";
const CURSOR = "_";
const MIRA = "MIRA> ";
/** What MIRA writes while she waits for an answer to come from afar. */
export const WAITING = "...";
const MAX_DRAFT = COLUMNS - PROMPT.length - CURSOR.length;

/** Seconds before the first vigilance check, then between two checks. */
const FIRST_CHECK = 45;
const CHECK_EVERY = 180;
/** Seconds after which an answer to the vigilance check is slow. */
const SLOW_ANSWER = 20;
const CHECK_QUESTION = ["CONTROLE DE VIGILANCE.", "TOUJOURS LA ? REPONDS-MOI."];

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
  /** When the pending vigilance question was fully written, or `null` when none is pending. */
  readonly check: number | null;
  /** When MIRA asks the next vigilance question. */
  readonly nextCheck: number;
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
  return { lines: say([], opening, 0), draft: "", topic: null, check: null, nextCheck: FIRST_CHECK };
}

/** Keys the Minitel uses: printable characters, Backspace and Enter. */
export function isMinitelKey(key: string): boolean {
  return key.length === 1 || key === "Backspace" || key === "Enter";
}

function withMira(sentences: readonly string[]): string[] {
  return sentences.map((sentence) => MIRA + sentence);
}

/** MIRA asks, unprompted, whether the explorer is still there, once the time of the next check has come. */
export function tick(state: Conversation, now: number): Conversation {
  if (state.check !== null || now < state.nextCheck) {
    return state;
  }
  const lines = say(state.lines, withMira(CHECK_QUESTION), now);
  return { ...state, lines, check: quietFrom(lines) };
}

/** MIRA speaks unprompted, once done with what she was saying. Her next vigilance question waits for her to be done. */
export function speak(state: Conversation, sentences: readonly string[], now: number): Conversation {
  const lines = say(state.lines, withMira(sentences), now);
  return { ...state, lines, nextCheck: Math.max(state.nextCheck, quietFrom(lines) + FIRST_CHECK) };
}

/** MIRA stops short at a time: what she has not finished typing is dropped, what the explorer sent stays. */
export function hush(state: Conversation, now: number): Conversation {
  const lines = state.lines.filter((line) => line.text.startsWith(PROMPT) || line.from + typingTime(line.text) <= now);
  return { ...state, lines };
}

/** Confirms the presence of the explorer, with the time taken to answer. */
function checkReply(seconds: number, topic: Topic | null): MiraReply {
  const advice = seconds > SLOW_ANSWER ? "REPONSE LENTE. BOIS ET METS-TOI A L'OMBRE." : "VIGILANCE OK.";
  return { lines: [`PRESENCE CONFIRMEE EN ${Math.round(seconds)} S.`, advice, "RAPPORT ENVOYE AU QG."], topic };
}

function send(state: Conversation, now: number, mission: MissionState): Conversation {
  const input = state.draft.trim();
  if (input === "") {
    return state;
  }
  const answer =
    state.check === null
      ? reply(input, { mission, topic: state.topic })
      : checkReply(Math.max(0, now - state.check), state.topic);
  return {
    lines: say(echo(state.lines, input, now), withMira(answer.lines), now),
    draft: "",
    topic: answer.topic,
    check: null,
    nextCheck: state.check === null ? state.nextCheck : now + CHECK_EVERY,
  };
}

/** True when MIRA has no scripted answer for the draft: no vigilance check waits for it and it names no known subject. */
export function isOpenQuestion(state: Conversation): boolean {
  return state.check === null && isFreeQuestion(state.draft);
}

/** Sends the draft without answering it: whoever takes the question answers later, through `speak`. */
export function handOver(state: Conversation, now: number): Conversation {
  return { ...state, lines: echo(state.lines, state.draft.trim(), now), draft: "" };
}

/** A Minitel key pressed at a time, in seconds, with the mission as it stands. */
export function pressKey(state: Conversation, key: string, now: number, mission: MissionState): Conversation {
  if (key === "Enter") {
    return send(state, now, mission);
  }
  const draft = key === "Backspace" ? state.draft.slice(0, -1) : (state.draft + minitelText(key)).slice(0, MAX_DRAFT);
  return { ...state, draft };
}

/** What can be heard of the tube at a time. */
export interface Typing {
  /** Characters MIRA has typed so far: it only grows. */
  readonly typed: number;
  /** Length of the draft of the explorer. */
  readonly draft: number;
  /** True while MIRA still has text to type. */
  readonly busy: boolean;
  /** True while her last line, fully typed, says she waits for an answer from afar. */
  readonly waiting: boolean;
  /** True while a vigilance question waits for its answer. */
  readonly checking: boolean;
}

/** What can be heard of the tube at a time, in seconds: her lines only, the echo of the explorer appears at once. */
export function typingOf(state: Conversation, now: number): Typing {
  const typed = state.lines
    .filter((line) => line.from <= now && !line.text.startsWith(PROMPT))
    .reduce((sum, line) => sum + Math.min(line.text.length, Math.floor((now - line.from) * CHARS_PER_SECOND)), 0);
  const last = state.lines.at(-1);
  return {
    typed,
    draft: state.draft.length,
    busy: now < quietFrom(state.lines),
    waiting: last?.text === MIRA + WAITING && now >= quietFrom(state.lines),
    checking: state.check !== null,
  };
}

/** The last lines typed so far, then the prompt with its blinking cursor. */
export function screenLines(state: Conversation, now: number): string[] {
  const shown = state.lines
    .filter((line) => line.from <= now)
    .map((line) => line.text.slice(0, Math.floor((now - line.from) * CHARS_PER_SECOND)));
  const cursor = Math.floor(now * BLINKS_PER_SECOND) % 2 === 0 ? CURSOR : "";
  return [...shown.slice(-ROWS), PROMPT + state.draft + cursor];
}
