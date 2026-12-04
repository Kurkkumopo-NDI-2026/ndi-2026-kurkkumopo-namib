import { type MissionState, RAID_DAYS } from "../game/state";
import { type Poster, quietly } from "./api";

export interface RunReport {
  readonly outcome: "won" | "lost";
  /** Days held to their dusk: the field the backend ranks runs by. No points are counted in the game. */
  readonly score: number;
  readonly day: number;
  readonly objectivesDone: number;
  readonly objectivesTotal: number;
  readonly lossReason: MissionState["lossReason"];
}

export type Getter = (url: string) => Promise<unknown>;

/** Days Stéphane held to their dusk: all of them once won, the ones before the day lost otherwise. */
function daysHeld(mission: MissionState): number {
  return mission.outcome === "won" ? RAID_DAYS : mission.day - 1;
}

export function runOf(mission: MissionState): RunReport | null {
  if (mission.outcome === "running") return null;
  return {
    outcome: mission.outcome,
    score: daysHeld(mission),
    day: mission.day,
    objectivesDone: mission.objectives.filter((objective) => objective.done).length,
    objectivesTotal: mission.objectives.length,
    lossReason: mission.lossReason,
  };
}

export function bestLine(answer: unknown): string {
  const runs = (answer as { runs?: unknown } | null)?.runs;
  if (!Array.isArray(runs) || runs.length === 0) return "";
  const best = (runs[0] as { score?: unknown }).score;
  return typeof best === "number" ? `Record du camp : ${best} / ${RAID_DAYS} jours tenus` : "";
}

export interface RunRecorder {
  observe(mission: MissionState): void;
  best(): string;
}

export function createRunRecorder(runsUrl: string, post: Poster, get: Getter): RunRecorder {
  let recorded = false;
  let best = "";
  return {
    observe(mission) {
      const run = runOf(mission);
      if (run === null) {
        recorded = false;
        return;
      }
      if (recorded) return;
      recorded = true;
      void quietly(post, runsUrl, JSON.stringify(run))
        .then(() => get(`${runsUrl}/best`))
        .then((answer) => {
          best = bestLine(answer);
        })
        .catch(() => null);
    },
    best: () => best,
  };
}

export async function browserGet(url: string): Promise<unknown> {
  const response = await fetch(url);
  return response.ok ? response.json() : null;
}
