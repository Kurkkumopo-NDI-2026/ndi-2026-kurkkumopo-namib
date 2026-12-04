import { mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { LOST, WON } from "../testing/runs.js";
import { BEST, openRuns } from "./runs.js";

let dir: string;

beforeEach(() => {
  dir = mkdtempSync(join(tmpdir(), "namib-runs-"));
  vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  rmSync(dir, { recursive: true, force: true });
  vi.restoreAllMocks();
});

describe("RunStore", () => {
  it("keeps the runs and lists the best first", () => {
    const store = openRuns(":memory:", () => Date.UTC(2026, 11, 4, 3, 0))!;

    expect(store.add(LOST)).toBe(1);
    expect(store.add(WON)).toBe(2);

    expect(store.best(10)).toEqual([
      { id: 2, finishedAt: "2026-12-04T03:00:00.000Z", ...WON },
      { id: 1, finishedAt: "2026-12-04T03:00:00.000Z", ...LOST },
    ]);
    expect(store.best(1)).toHaveLength(1);
  });

  it("reads the best runs from an index, without sorting the whole table", () => {
    const path = join(dir, "runs.db");
    openRuns(path, Date.now);
    const db = new DatabaseSync(path);
    const plan = db.prepare(`EXPLAIN QUERY PLAN ${BEST}`).all(10).map((row) => String(row.detail));
    db.close();

    expect(plan.join("\n")).toContain("USING INDEX runs_best");
    expect(plan.join("\n")).not.toContain("TEMP B-TREE");
  });

  it("keeps the runs in a file between openings", () => {
    const path = join(dir, "runs.db");
    openRuns(path, Date.now)!.add(WON);

    expect(openRuns(path, Date.now)!.best(10)).toEqual([expect.objectContaining(WON)]);
  });

  it("gives null when the file is not a database", () => {
    const path = join(dir, "garbage.db");
    writeFileSync(path, "this is not sqlite, this is sand ".repeat(64));

    expect(openRuns(path, Date.now)).toBeNull();
  });

  it("gives null when the database cannot be opened", () => {
    expect(openRuns(join(dir, "missing", "runs.db"), Date.now)).toBeNull();
  });
});
