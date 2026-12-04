import type { SQLInputValue } from "node:sqlite";
import type { Run, StoredRun } from "../domain/runs.js";
import { Database } from "./database.js";

const SCHEMA = `CREATE TABLE IF NOT EXISTS runs (
  id INTEGER PRIMARY KEY,
  finished_at TEXT NOT NULL,
  outcome TEXT NOT NULL CHECK (outcome IN ('won', 'lost')),
  score INTEGER NOT NULL,
  day INTEGER NOT NULL,
  objectives_done INTEGER NOT NULL,
  objectives_total INTEGER NOT NULL,
  loss_reason TEXT
);
CREATE INDEX IF NOT EXISTS runs_best ON runs (score DESC, id ASC)`;

const INSERT = `INSERT INTO runs (finished_at, outcome, score, day, objectives_done, objectives_total, loss_reason)
VALUES (?, ?, ?, ?, ?, ?, ?)`;

export const BEST = `SELECT id, finished_at, outcome, score, day, objectives_done, objectives_total, loss_reason
FROM runs ORDER BY score DESC, id ASC LIMIT ?`;

function toRun(row: Record<string, SQLInputValue>): StoredRun {
  return {
    id: Number(row.id),
    finishedAt: String(row.finished_at),
    outcome: row.outcome === "won" ? "won" : "lost",
    score: Number(row.score),
    day: Number(row.day),
    objectivesDone: Number(row.objectives_done),
    objectivesTotal: Number(row.objectives_total),
    lossReason: row.loss_reason === "water" || row.loss_reason === "heat" ? row.loss_reason : null,
  };
}

export class RunStore {
  constructor(
    private readonly db: Database,
    private readonly clock: () => number,
  ) {
    db.exec(SCHEMA);
  }

  add(run: Run): number {
    const finishedAt = new Date(this.clock()).toISOString();
    return this.db.run(
      INSERT,
      finishedAt,
      run.outcome,
      run.score,
      run.day,
      run.objectivesDone,
      run.objectivesTotal,
      run.lossReason,
    );
  }

  best(limit: number): StoredRun[] {
    return this.db.all(BEST, limit).map(toRun);
  }
}

export function openRuns(path: string, clock: () => number): RunStore | null {
  const db = Database.open(path);
  if (db === null) return null;
  try {
    return new RunStore(db, clock);
  } catch {
    db.close();
    return null;
  }
}
