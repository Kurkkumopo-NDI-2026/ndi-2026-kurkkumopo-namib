import { describe, expect, it } from "vitest";
import { applyCommand } from "../game/commands";
import { runCountdown } from "../game/decisions";
import { remembered } from "../game/projection";
import { DAY_SECONDS, MISSION_MINUTES_PER_SECOND, type MissionState, RAID_DAYS, startMission } from "../game/state";
import { flySurvey } from "../game/survey";
import { playThrough } from "../game/tick";
import { runVigilance } from "../game/vigilance";
import { type Suggestion, suggest } from "./suggestions";
import { CHANGE_OF_MIND_SECONDS, listen, SILENT_VOICE, undoes } from "./voice";

/** Real seconds of each step of the simulated raid, as a few frames of the game. */
const STEP = 0.5;
/** Long enough for four days of watch and their crises. */
const LONGEST_RAID = 2 * RAID_DAYS * DAY_SECONDS;

/** Seconds of play the objective of the day may stay open with no step of it suggested. */
const STEP_GAP = 45;

interface Said {
  readonly at: number;
  readonly day: number;
  readonly suggestion: Suggestion;
}

interface Raid {
  readonly end: MissionState;
  readonly said: readonly Said[];
  /** The longest stretch, in seconds of play, the objective of the day was open with nothing standing to do. */
  readonly longestUnguided: number;
}

/**
 * Plays a whole raid as the game loop does, a crisis left alone running out on its own, the survey drone flown by
 * MIRA once launched. Stéphane takes every order MIRA brings up the moment she does, or none of them.
 */
function playRaid(seed: number, accepts: boolean): Raid {
  const advise = remembered(suggest);
  let mission = startMission(seed);
  let voice = SILENT_VOICE;
  const said: Said[] = [];
  let guided = 0;
  let longestUnguided = 0;
  for (let now = 0; mission.outcome === "running" && now < LONGEST_RAID; now += STEP) {
    mission = playThrough(flySurvey(runCountdown(runVigilance(mission, STEP), STEP), STEP), STEP * MISSION_MINUTES_PER_SECOND);
    const suggestions = advise(mission);
    const open = mission.objectives.some(({ day, done }) => day === mission.day && !done);
    // Something to do or to wait on stands, other than the calm line kept for once the work of the day is done.
    guided = !open || suggestions.some(({ id }) => !id.startsWith("calm-")) ? now : guided;
    longestUnguided = Math.max(longestUnguided, now - guided);
    const heard = listen(voice, suggestions, now);
    voice = heard.voice;
    for (const suggestion of heard.fresh) {
      said.push({ at: now, day: mission.day, suggestion });
      mission = accepts && suggestion.command ? applyCommand(mission, suggestion.command) : mission;
    }
  }
  return { end: mission, said, longestUnguided };
}

/** The demo seed, then a few others. */
const SEEDS = [2019, 1, 7, 42, 99, 314];
const raids = SEEDS.map((seed) => ({ seed, accepted: playRaid(seed, true), refused: playRaid(seed, false) }));

/** Suggestions per day of the raid. */
function perDay(said: readonly Said[]): number[] {
  return Array.from({ length: RAID_DAYS }, (_, day) => said.filter((item) => item.day === day + 1).length);
}

/** The most suggestions outside crises within any ten seconds. */
function burst(said: readonly Said[]): number {
  const calm = said.filter(({ suggestion }) => suggestion.crisis === null);
  return Math.max(0, ...calm.map(({ at }) => calm.filter((other) => other.at >= at && other.at < at + 10).length));
}

/** Pairs of orders where the later one undoes the earlier one within a minute. */
function changesOfMind(said: readonly Said[]): string[] {
  return said.flatMap((earlier, rank) =>
    said
      .slice(rank + 1)
      .filter((later) => later.at - earlier.at < CHANGE_OF_MIND_SECONDS)
      .filter((later) => earlier.suggestion.command && later.suggestion.command)
      .filter((later) => undoes(earlier.suggestion.command!, later.suggestion.command!))
      .map((later) => `${earlier.suggestion.id} then ${later.suggestion.id}`),
  );
}

describe("a whole raid by MIRA's suggestions", () => {
  it("is survived by taking every suggestion, with every objective done, on every seed", () => {
    for (const { accepted } of raids) {
      expect(accepted.end.outcome).toBe("won");
      expect(accepted.end.objectives.every(({ done }) => done)).toBe(true);
    }
  });

  it("brings up one suggestion every one to two and a half hours of the day on average, without ever flooding", () => {
    for (const { accepted, refused } of raids) {
      const days = perDay(accepted.said).filter((count) => count > 0);
      const average = days.reduce((sum, count) => sum + count, 0) / days.length;
      expect(DAY_SECONDS / average).toBeGreaterThanOrEqual(60 / MISSION_MINUTES_PER_SECOND);
      expect(DAY_SECONDS / average).toBeLessThanOrEqual(150 / MISSION_MINUTES_PER_SECOND);
      expect(burst(accepted.said)).toBeLessThanOrEqual(2);
      expect(burst(refused.said)).toBeLessThanOrEqual(2);
    }
  });

  it("always has a step of the objective of the day standing while it is open", () => {
    for (const { accepted, refused } of raids) {
      expect(accepted.longestUnguided).toBeLessThanOrEqual(STEP_GAP);
      expect(refused.longestUnguided).toBeLessThanOrEqual(STEP_GAP);
    }
  });

  it("never brings up an order that undoes the one before within a minute", () => {
    for (const { accepted, refused } of raids) {
      expect(changesOfMind(accepted.said)).toEqual([]);
      expect(changesOfMind(refused.said)).toEqual([]);
    }
  });

  it("does worse when every suggestion is refused", () => {
    const done = (end: MissionState): number => end.objectives.filter((objective) => objective.done).length;
    for (const { accepted, refused } of raids) {
      expect(done(refused.end)).toBeLessThan(done(accepted.end));
    }
    expect(raids.some(({ refused }) => refused.end.outcome === "lost")).toBe(true);
  });
});
