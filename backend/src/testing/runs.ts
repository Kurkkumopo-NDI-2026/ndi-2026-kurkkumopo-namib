import type { Run } from "../domain/runs.js";

export const WON: Run = { outcome: "won", score: 1800, day: 4, objectivesDone: 3, objectivesTotal: 3, lossReason: null };
export const LOST: Run = { outcome: "lost", score: 420, day: 2, objectivesDone: 1, objectivesTotal: 3, lossReason: "heat" };
