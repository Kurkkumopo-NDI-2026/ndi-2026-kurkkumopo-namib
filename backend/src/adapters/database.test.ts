import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Database, DatabaseError } from "./database.js";

let err: ReturnType<typeof vi.spyOn>;

function logged() {
  return err.mock.calls.map((call) => JSON.parse(String(call[0])));
}

beforeEach(() => {
  err = vi.spyOn(process.stderr, "write").mockImplementation(() => true);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("Database", () => {
  it("runs statements and reads rows back", () => {
    const db = Database.open(":memory:")!;
    db.exec("CREATE TABLE t (id INTEGER PRIMARY KEY, name TEXT)");

    expect(db.run("INSERT INTO t (name) VALUES (?)", "dune")).toBe(1);
    expect(db.all("SELECT name FROM t WHERE id = ?", 1)).toEqual([{ name: "dune" }]);
    expect(err).not.toHaveBeenCalled();
    db.close();
  });

  it("logs a failed query with its SQL and throws a DatabaseError", () => {
    const db = Database.open(":memory:")!;

    expect(() => db.all("SELECT * FROM missing WHERE id = ?", 1)).toThrow(DatabaseError);
    expect(logged()).toEqual([
      expect.objectContaining({
        level: "error",
        component: "db",
        msg: expect.stringContaining("no such table: missing"),
        query: "SELECT * FROM missing WHERE id = ?",
        code: "ERR_SQLITE_ERROR",
        errcode: 1,
        errstr: "SQL logic error",
      }),
    ]);
    db.close();
  });

  it("logs a database that cannot be opened and gives null", () => {
    expect(Database.open("/nonexistent/namib/runs.db")).toBeNull();
    expect(logged()).toEqual([
      expect.objectContaining({
        level: "error",
        component: "db",
        msg: expect.stringContaining("cannot open the database"),
        path: "/nonexistent/namib/runs.db",
        code: "ERR_SQLITE_ERROR",
      }),
    ]);
  });
});
