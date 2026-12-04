import { afterEach, describe, expect, it, vi } from "vitest";
import { score } from "../game/mission";
import { type MissionState, startMission } from "../game/state";
import { bestLine, browserGet, createRunRecorder, runOf } from "./runs";

const running = startMission(1);
const won: MissionState = {
  ...running,
  outcome: "won",
  day: 4,
  objectives: running.objectives.map((objective, index) => ({ ...objective, done: index > 0 })),
};
const lost: MissionState = { ...running, outcome: "lost", day: 2, lossReason: "heat" };

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

afterEach(() => {
  vi.unstubAllGlobals();
});

describe("runOf", () => {
  it("has nothing while the mission runs", () => {
    expect(runOf(running)).toBeNull();
  });

  it("sums up a finished mission", () => {
    expect(runOf(won)).toEqual({
      outcome: "won",
      score: score(won),
      day: 4,
      objectivesDone: running.objectives.length - 1,
      objectivesTotal: running.objectives.length,
      lossReason: null,
    });
    expect(runOf(lost)).toMatchObject({ outcome: "lost", day: 2, lossReason: "heat", objectivesDone: 0 });
  });
});

describe("bestLine", () => {
  it("shows the best score of the camp", () => {
    expect(bestLine({ runs: [{ score: 1800 }, { score: 400 }] })).toBe("Record du camp : 1800");
  });

  it.each([null, {}, { runs: [] }, { runs: "nope" }, { runs: [{ score: "high" }] }])("stays empty for %j", (answer) => {
    expect(bestLine(answer)).toBe("");
  });
});

describe("createRunRecorder", () => {
  function recorder(get = vi.fn(async (_url: string): Promise<unknown> => ({ runs: [{ score: 1800 }] }))) {
    const post = vi.fn(async (_url: string, _body: string) => ({ status: 201 }));
    return { runs: createRunRecorder("/api/runs", post, get), post, get };
  }

  it("records a finished mission once, then shows the record", async () => {
    const { runs, post, get } = recorder();

    runs.observe(running);
    runs.observe(won);
    runs.observe(won);
    await flush();

    expect(post).toHaveBeenCalledTimes(1);
    expect(post).toHaveBeenCalledWith("/api/runs", JSON.stringify(runOf(won)));
    expect(get).toHaveBeenCalledWith("/api/runs/best");
    expect(runs.best()).toBe("Record du camp : 1800");
  });

  it("records again once the mission starts over", async () => {
    const { runs, post } = recorder();

    runs.observe(lost);
    runs.observe(running);
    runs.observe(won);
    await flush();

    expect(post).toHaveBeenCalledTimes(2);
  });

  it("keeps quiet when the backend cannot be reached", async () => {
    const { runs } = recorder(vi.fn(() => Promise.reject(new Error("offline"))));

    runs.observe(won);
    await flush();

    expect(runs.best()).toBe("");
  });
});

describe("browserGet", () => {
  it("reads the JSON of a successful answer, nothing otherwise", async () => {
    const fetch = vi
      .fn()
      .mockResolvedValueOnce({ ok: true, json: async () => ({ runs: [] }) })
      .mockResolvedValueOnce({ ok: false, json: async () => ({ error: "database unavailable" }) });
    vi.stubGlobal("fetch", fetch);

    await expect(browserGet("/api/runs/best")).resolves.toEqual({ runs: [] });
    await expect(browserGet("/api/runs/best")).resolves.toBeNull();
    expect(fetch).toHaveBeenCalledWith("/api/runs/best");
  });
});
