import { describe, expect, it } from "vitest";
import type { Suggestion } from "./suggestions";
import {
  CHANGE_OF_MIND_SECONDS,
  FORGET_SECONDS,
  listen,
  SILENT_VOICE,
  SPACING_SECONDS,
  undoes,
  USEFUL_SECONDS,
  type Voice,
} from "./voice";

function suggestion(id: string, priority: Suggestion["priority"], command: Suggestion["command"] = null): Suggestion {
  return { id, priority, text: id, command, hint: "", effect: [], crisis: null };
}

const FOLD = suggestion("fold", "urgent", { type: "foldPanels", folded: true });
const UNFOLD = suggestion("unfold", "useful", { type: "foldPanels", folded: false });
const CRISIS = suggestion("crisis-1", "vital", { type: "choose", crisis: 1, option: 0 });
const STORM = suggestion("crisis-2", "vital", { type: "choose", crisis: 2, option: 0 });
const CALM = suggestion("calm-1-1", "useful");
const REPAIR = suggestion("repair-mule", "urgent", { type: "repair", machine: "mule" });

/** The ids brought up at each time, the suggestions standing the same. */
function say(times: readonly number[], suggestions: readonly Suggestion[], voice: Voice = SILENT_VOICE): string[][] {
  let current = voice;
  return times.map((now) => {
    const heard = listen(current, suggestions, now);
    current = heard.voice;
    return heard.fresh.map(({ id }) => id);
  });
}

describe("undoes", () => {
  it("knows an order the other way", () => {
    expect(undoes(FOLD.command!, UNFOLD.command!)).toBe(true);
    expect(undoes(FOLD.command!, FOLD.command!)).toBe(false);
    expect(
      undoes({ type: "deploy", machine: "mule", deployed: true }, { type: "deploy", machine: "mule", deployed: false }),
    ).toBe(true);
    expect(
      undoes(
        { type: "deploy", machine: "mule", deployed: true },
        { type: "deploy", machine: "scout", deployed: false },
      ),
    ).toBe(false);
    expect(undoes(REPAIR.command!, REPAIR.command!)).toBe(false);
    expect(undoes(CRISIS.command!, STORM.command!)).toBe(false);
  });
});

describe("listen", () => {
  it("brings up a situation once, for as long as it lasts", () => {
    expect(say([0, 1, 40], [REPAIR])).toEqual([["repair-mule"], [], []]);
  });

  it("brings it up again once it was over long enough to be a new one", () => {
    const first = listen(SILENT_VOICE, [REPAIR], 0).voice;
    const gone = listen(first, [], 10).voice;
    expect(listen(gone, [REPAIR], 10 + FORGET_SECONDS - 1).fresh).toEqual([]);
    const later = listen(gone, [], 10 + FORGET_SECONDS).voice;
    expect(later.heard).toEqual({});
    expect(listen(later, [REPAIR], 10 + FORGET_SECONDS).fresh).toEqual([REPAIR]);
  });

  it("brings up every vital one at once, and one other at most, then spaces the others", () => {
    expect(say([0], [CRISIS, STORM, REPAIR, FOLD])).toEqual([["crisis-1", "crisis-2"]]);
    expect(say([0, SPACING_SECONDS - 1, SPACING_SECONDS], [REPAIR, FOLD])).toEqual([["repair-mule"], [], ["fold"]]);
    expect(say([0, SPACING_SECONDS - 1], [CRISIS, FOLD])).toEqual([["crisis-1"], []]);
  });

  it("brings up what is only useful once every half minute", () => {
    const useful = [CALM, suggestion("calm-1-2", "useful")];
    expect(say([0, SPACING_SECONDS, USEFUL_SECONDS], useful)).toEqual([["calm-1-1"], [], ["calm-1-2"]]);
    expect(say([0, SPACING_SECONDS], [CALM, REPAIR])).toEqual([["calm-1-1"], ["repair-mule"]]);
  });

  it("says only the advice on a crisis while one waits, and the rest once it is answered", () => {
    const choose = { ...CRISIS, crisis: 1 };
    expect(say([0, 1], [choose, REPAIR])).toEqual([["crisis-1"], []]);
    const answered = listen(listen(SILENT_VOICE, [choose, REPAIR], 0).voice, [REPAIR], 5);
    expect(answered.fresh).toEqual([REPAIR]);
  });

  it("never suggests undoing an order she suggested within a minute", () => {
    const folded = listen(SILENT_VOICE, [FOLD], 0).voice;
    expect(listen(folded, [UNFOLD], CHANGE_OF_MIND_SECONDS - 1).fresh).toEqual([]);
    expect(listen(folded, [UNFOLD], CHANGE_OF_MIND_SECONDS).fresh).toEqual([UNFOLD]);
    const later = listen(listen(folded, [], CHANGE_OF_MIND_SECONDS).voice, [REPAIR], CHANGE_OF_MIND_SECONDS);
    expect(later.voice.orders).toEqual([{ command: REPAIR.command, at: CHANGE_OF_MIND_SECONDS }]);
  });
});
