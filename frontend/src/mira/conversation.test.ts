import { describe, expect, it } from "vitest";
import { startMission } from "../game/state";
import {
  alarm,
  ALARM,
  ALARM_SECONDS,
  bannerOf,
  CHECK_EVERY,
  COLUMNS,
  type Conversation,
  handOver,
  HISTORY_LINE,
  isMinitelKey,
  isOpenQuestion,
  pressKey,
  ROWS,
  screenLines,
  screenRows,
  speak,
  startConversation,
  tick,
  typingOf,
  WAITING,
  wrap,
  hush,
} from "./conversation";

const MORNING = startMission(2019);
/** A time when the cursor is shown. */
const LATER = 100;

function typeText(state: Conversation, text: string, now = LATER): Conversation {
  return [...text].reduce((typed, key) => pressKey(typed, key, now, MORNING), state);
}

function sendText(state: Conversation, text: string, now = LATER): Conversation {
  return pressKey(typeText(state, text, now), "Enter", now, MORNING);
}

describe("wrap", () => {
  it("keeps short text on one line", () => {
    expect(wrap("MIRA> BONJOUR", 6)).toEqual(["MIRA> BONJOUR"]);
  });

  it("cuts long text at spaces and indents the next lines", () => {
    const rows = wrap("MIRA> " + "ABCDEFGHI ".repeat(9).trim(), 6);
    expect(rows).toHaveLength(3);
    expect(rows[1].startsWith("      ABCDEFGHI")).toBe(true);
    for (const row of rows) {
      expect(row.length).toBeLessThanOrEqual(COLUMNS);
    }
  });
});

describe("isMinitelKey", () => {
  it("takes characters, Backspace, Enter and the keys that scroll only", () => {
    const keys = ["a", " ", "é", "Backspace", "Enter", "ArrowUp", "ArrowDown", "PageUp", "PageDown"];
    expect(keys.every(isMinitelKey)).toBe(true);
    expect(["Tab", "Escape", "Shift", "ArrowLeft", "ArrowRight"].some(isMinitelKey)).toBe(false);
  });
});

describe("a conversation", () => {
  const opening = ["LIAISON QG ... OK", "", "MIRA> BONJOUR."];

  it("types the opening out from the start", () => {
    const state = startConversation(opening);
    expect(screenLines(state, 0)).toEqual(["", "> _"]);
    expect(screenLines(state, 0.1)[0]).toBe("LIAI");
    expect(screenLines(state, LATER)).toEqual([...opening, "> _"]);
  });

  it("blinks the cursor of the prompt", () => {
    const state = startConversation([]);
    expect(screenLines(state, 0.6)).toEqual(["> "]);
    expect(screenLines(state, 1.1)).toEqual(["> _"]);
  });

  it("writes what is typed in uppercase without accents, and deletes on Backspace", () => {
    let state = typeText(startConversation([]), "Météo!");
    expect(screenLines(state, LATER).at(-1)).toBe("> METEO!_");
    state = pressKey(state, "Backspace", LATER, MORNING);
    expect(state.draft).toBe("METEO");
    expect(pressKey(startConversation([]), "Backspace", LATER, MORNING).draft).toBe("");
  });

  it("stops the prompt at the edge of the tube", () => {
    const state = typeText(startConversation([]), "A".repeat(60));
    expect(screenLines(state, LATER).at(-1)).toHaveLength(COLUMNS);
  });

  it("ignores an empty message", () => {
    const state = sendText(startConversation(opening), "   ");
    expect(state.lines).toHaveLength(opening.length);
  });

  it("echoes the message at once, then types the answer of MIRA out", () => {
    const state = sendText(startConversation([]), "menu");
    expect(state.draft).toBe("");
    expect(screenLines(state, LATER)).toEqual(["> MENU", "", "> _"]);
    const done = screenLines(state, LATER + 10);
    expect(done[0]).toBe("> MENU");
    expect(done[1]).toBe("MIRA> TAPE UN MOT, PUIS ENTREE :");
    expect(done.every((line) => line.length <= COLUMNS)).toBe(true);
  });

  it("waits for MIRA to finish before writing the next exchange", () => {
    let state = sendText(startConversation([]), "menu");
    state = sendText(state, "robots", LATER + 0.1);
    const echo = state.lines.find((line) => line.text === "> ROBOTS");
    expect(echo?.from).toBeGreaterThan(LATER + 1);
  });

  it("remembers the last advice, to explain it", () => {
    const state = sendText(sendText(startConversation([]), "alertes"), "pourquoi", LATER + 10);
    expect(state.topic).toBe("alerts");
    expect(screenLines(state, LATER + 20).join(" ")).toContain("DRONE : VA A LA BALISE ORANGE,");
  });

  it("scrolls, keeping the last lines above the prompt", () => {
    let state = startConversation([]);
    for (let turn = 0; turn < 4; turn++) {
      state = sendText(state, "robots", LATER + turn * 10);
    }
    const lines = screenLines(state, LATER + 60);
    expect(lines).toHaveLength(ROWS + 1);
    expect(lines.at(-3)).toBe("MIRA> CARTE : ECRAN A GAUCHE DU BUREAU.");
    expect(lines.at(-2)).toBe("MIRA> CONSEIL : TOUT TOURNE, RIEN A FAIRE.");
  });
});

describe("reading back", () => {
  /** Twenty-five lines, all typed out by LATER: fifteen more than the tube shows. */
  const history = Array.from({ length: 25 }, (_, rank) => `LIGNE ${rank}`);
  const lines = (from: number, to: number): string[] => history.slice(from, to);

  function press(state: Conversation, ...keys: string[]): Conversation {
    return keys.reduce((pressed, key) => pressKey(pressed, key, LATER, MORNING), state);
  }

  it("scrolls back a line with the arrow up, and shows how to return in place of the prompt", () => {
    const state = press(startConversation(history), "ArrowUp");
    expect(state.scroll).toBe(1);
    expect(screenLines(state, LATER)).toEqual([...lines(14, 24), HISTORY_LINE]);
  });

  it("scrolls a screen at a time with the pages, no further back than the first line", () => {
    const back = press(startConversation(history), "PageUp");
    expect(back.scroll).toBe(ROWS - 1);
    const first = press(back, "PageUp");
    expect(first.scroll).toBe(15);
    expect(screenLines(first, LATER)).toEqual([...lines(0, 10), HISTORY_LINE]);
    expect(press(first, "ArrowUp").scroll).toBe(15);
  });

  it("comes back down to the prompt, no further than the last line", () => {
    const back = press(startConversation(history), "PageUp", "PageUp");
    expect(press(back, "ArrowDown").scroll).toBe(14);
    expect(press(back, "PageDown").scroll).toBe(15 - (ROWS - 1));
    const down = press(back, "PageDown", "PageDown");
    expect(down.scroll).toBe(0);
    expect(screenLines(down, LATER)).toEqual([...lines(15, 25), "> _"]);
    expect(press(down, "ArrowDown", "PageDown").scroll).toBe(0);
  });

  it("has nothing to scroll while the conversation fits the tube", () => {
    expect(press(startConversation(["LIAISON QG ... OK"]), "ArrowUp", "PageUp").scroll).toBe(0);
  });

  it("returns to the prompt as soon as the explorer types, deletes, sends or hands over", () => {
    const back = press(startConversation(history), "PageUp");
    expect(typeText(back, "a").scroll).toBe(0);
    expect(press(back, "Backspace").scroll).toBe(0);
    expect(sendText(back, "menu").scroll).toBe(0);
    expect(handOver(typeText(back, "que faire"), LATER).scroll).toBe(0);
  });

  it("keeps what is read back under the eyes while MIRA writes below", () => {
    const back = press(startConversation(history), "ArrowUp");
    const spoken = speak(back, ["JE SUIS MIRA.", "TU ES SEUL AU CAMP."], LATER);
    expect(spoken.scroll).toBe(3);
    expect(screenLines(spoken, LATER + 10)).toEqual(screenLines(back, LATER));
    expect(speak(startConversation(history), ["JE SUIS MIRA."], LATER).scroll).toBe(0);
  });
});

describe("the vigilance check", () => {
  it("asks unprompted whether the explorer is still there", () => {
    const quiet = tick(startConversation([]), 44);
    expect(quiet.lines).toHaveLength(0);
    const asked = tick(quiet, 45);
    expect(screenLines(asked, 50).join(" ")).toContain("TOUJOURS LA ?");
    expect(tick(asked, 46)).toBe(asked);
  });

  it("notes the reaction time of the answer, and plans the next check", () => {
    const asked = tick(startConversation([]), 45);
    const answered = sendText(asked, "oui", 50);
    const text = screenLines(answered, 60).join(" ");
    expect(text).toMatch(/PRESENCE CONFIRMEE EN 4 S\./);
    expect(text).toContain("VIGILANCE OK.");
    expect(answered.check).toBeNull();
    expect(tick(answered, 49 + CHECK_EVERY).lines).toHaveLength(answered.lines.length);
    expect(tick(answered, 50 + CHECK_EVERY).check).not.toBeNull();
  });

  it("worries about a slow answer", () => {
    const asked = tick(startConversation([]), 45);
    expect(screenLines(sendText(asked, "la", 80), 90).join(" ")).toContain("REPONSE LENTE");
  });

  it("counts an answer typed before the question is written as immediate", () => {
    const asked = tick(startConversation([]), 45);
    expect(screenLines(sendText(asked, "la", 45), 60).join(" ")).toContain("EN 0 S.");
  });

  it("keeps the subject of the last advice", () => {
    const asked = tick(sendText(startConversation([]), "meteo", 10), 45);
    expect(sendText(asked, "oui", 50).topic).toBe("weather");
  });
});

describe("hush", () => {
  it("drops what MIRA has not finished typing, and keeps what was typed and sent", () => {
    const said = speak(startConversation(["LIAISON QG ... OK"]), ["JE SUIS MIRA.", "TU ES SEUL AU CAMP."], 0);
    const sent = sendText(said, "etat", 0.5);
    const hushed = hush(sent, 0.5);
    expect(hushed.lines.map(({ text }) => text)).toEqual(["LIAISON QG ... OK", "> ETAT"]);
    expect(hush(said, LATER).lines).toEqual(said.lines);
  });
});

describe("speak", () => {
  it("lets MIRA speak unprompted, after what she was saying", () => {
    const state = speak(startConversation(["LIAISON QG ... OK"]), ["JE SUIS MIRA."], 0);
    expect(screenLines(state, LATER)).toEqual(["LIAISON QG ... OK", "MIRA> JE SUIS MIRA.", "> _"]);
    expect(state.lines[1].from).toBeGreaterThan(0);
  });

  it("holds the vigilance question until she is done speaking", () => {
    const spoken = speak(startConversation([]), ["JE SUIS MIRA."], 40);
    expect(tick(spoken, 45).check).toBeNull();
    expect(tick(spoken, 86).check).not.toBeNull();
    const answered = sendText(tick(startConversation([]), 45), "oui", 50);
    expect(speak(answered, ["OK."], 60).nextCheck).toBe(50 + CHECK_EVERY);
  });
});

describe("a question handed over", () => {
  it("is open only without a known subject and without a vigilance check waiting", () => {
    expect(isOpenQuestion(typeText(startConversation([]), "que faire"))).toBe(true);
    expect(isOpenQuestion(typeText(startConversation([]), "etat"))).toBe(false);
    const checking = tick(startConversation([]), 50);
    expect(isOpenQuestion(typeText(checking, "que faire", 60))).toBe(false);
  });

  it("is echoed without an answer, for whoever takes it to answer through speak", () => {
    const state = handOver(typeText(startConversation([]), " que faire "), LATER);
    expect(state.draft).toBe("");
    expect(screenLines(state, LATER + 10)).toEqual(["> QUE FAIRE", "> _"]);
    const answered = speak(state, ["RESTE A L'OMBRE."], LATER + 10);
    expect(screenLines(answered, LATER + 20)).toEqual(["> QUE FAIRE", "MIRA> RESTE A L'OMBRE.", "> _"]);
  });
});

describe("typingOf", () => {
  it("counts the characters MIRA typed so far, and whether she is still typing", () => {
    const state = startConversation(["BONJOUR", "PRET"]);
    expect(typingOf(state, 0)).toEqual({ typed: 0, draft: 0, busy: true, waiting: false, checking: false });
    expect(typingOf(state, 0.1).typed).toBe(4);
    expect(typingOf(state, 0.1).busy).toBe(true);
    expect(typingOf(state, 10)).toMatchObject({ typed: 11, busy: false });
  });

  it("leaves out the echo of the explorer, shown at once, and gives the length of his draft", () => {
    const quiet = startConversation([]);
    const sent = sendText(quiet, "ETAT", 10);
    const before = typingOf(sent, 10).typed;
    expect(before).toBe(0);
    expect(typingOf(typeText(quiet, "AB", 10), 10).draft).toBe(2);
  });

  it("tells when her last line waits for an answer from afar, once typed out", () => {
    const state = speak(startConversation([]), [WAITING], 0);
    expect(typingOf(state, 0).waiting).toBe(false);
    expect(typingOf(state, 5).waiting).toBe(true);
    expect(typingOf(speak(state, ["VOILA"], 5), 10).waiting).toBe(false);
  });

  it("tells while a vigilance question waits for its answer", () => {
    expect(typingOf(tick(startConversation([]), 1000), 1000).checking).toBe(true);
  });
});

describe("tones", () => {
  it("writes what MIRA says in a tone, or in the page ink without one", () => {
    let state = speak(startConversation([]), ["JE PROPOSE : RAPPELER LA MULE."], 0, "question");
    state = speak(state, ["BIEN."], 0);
    expect(screenRows(state, LATER).slice(0, 2)).toEqual([
      { text: "MIRA> JE PROPOSE : RAPPELER LA MULE.", tone: "question" },
      "MIRA> BIEN.",
    ]);
  });

  it("writes what the explorer sent and what he types in the ink of the explorer", () => {
    const state = typeText(sendText(startConversation([]), "ETAT"), "AB");
    const rows = screenRows(state, LATER + 0.2);
    expect(rows[0]).toEqual({ text: "> ETAT", tone: "typed" });
    expect(rows.at(-1)).toEqual({ text: "> AB_", tone: "typed" });
    expect(screenLines(state, LATER + 0.2).at(-1)).toBe("> AB_");
  });

  it("keeps the tones of the lines read back, with how to return in the page ink", () => {
    const state = Array.from({ length: ROWS + 2 }, (_, index) => index).reduce(
      (said, index) => speak(said, [`LIGNE ${index}`], 0, "alert"),
      startConversation([]),
    );
    const rows = screenRows(pressKey(state, "ArrowUp", LATER, MORNING), LATER);
    expect(rows[0]).toEqual({ text: "MIRA> LIGNE 1", tone: "alert" });
    expect(rows.at(-1)).toBe(HISTORY_LINE);
  });
});

describe("an alarm", () => {
  const BRIEF = ["!! TEMPETE DE SABLE", "TAPE 1, 2 OU 3"];

  it("wipes the tube, history included, and blinks ALERTE alone before MIRA writes about it in pink", () => {
    const busy = speak(sendText(startConversation(["BONJOUR."]), "ETAT", 10), ["ENCORE UNE CHOSE A DIRE."], 10);
    const state = alarm(pressKey(busy, "ArrowUp", 20, MORNING), BRIEF, 20);
    expect(state.scroll).toBe(0);
    expect(screenLines(state, 20)).toEqual(["> _"]);
    expect(screenLines(state, 20 + ALARM_SECONDS - 0.1)).toHaveLength(1);
    expect(bannerOf(state, 20)).toBe(ALARM);
    expect(bannerOf(state, 20 + 0.4)).toBe("");
    expect(bannerOf(state, 20 + 0.7)).toBe(ALARM);
    expect(bannerOf(state, 20 + ALARM_SECONDS)).toBe("");
    expect(bannerOf(state, 19)).toBe("");
    expect(screenRows(state, LATER)).toEqual([
      { text: "MIRA> !! TEMPETE DE SABLE", tone: "alert" },
      { text: "MIRA> TAPE 1, 2 OU 3", tone: "alert" },
      { text: "> _", tone: "typed" },
    ]);
  });

  it("shows no banner before any alert", () => {
    expect(bannerOf(startConversation([]), 0)).toBe("");
  });

  it("keeps the draft, and takes a message during the blink, written after what MIRA says of the alert", () => {
    const state = alarm(typeText(startConversation([]), "1", 20), BRIEF, 20);
    expect(state.draft).toBe("1");
    const sent = pressKey(state, "Enter", 21, MORNING);
    expect(screenLines(sent, LATER)).toEqual([
      "MIRA> !! TEMPETE DE SABLE",
      "MIRA> TAPE 1, 2 OU 3",
      "> 1",
      "MIRA> AUCUNE CRISE N'ATTEND CE CHIFFRE.",
      "> _",
    ]);
  });

  it("holds the vigilance check until MIRA is done writing about the alert", () => {
    const state = alarm(startConversation([]), BRIEF, 40);
    expect(tick(state, 50).check).toBeNull();
    expect(state.nextCheck).toBeGreaterThan(40 + ALARM_SECONDS);
  });
});
