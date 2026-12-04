import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import { log } from "../logger.js";

export class DatabaseError extends Error {
  override name = "DatabaseError";
}

type SqliteFailure = Error & {
  readonly code?: string;
  readonly errcode?: number;
  readonly errstr?: string;
};

function details(err: unknown) {
  const { message, code, errcode, errstr } = err as SqliteFailure;
  return { message, code, errcode, errstr };
}

export class Database {
  private constructor(private readonly db: DatabaseSync) {}

  static open(path: string): Database | null {
    try {
      return new Database(new DatabaseSync(path));
    } catch (err) {
      const failure = details(err);
      log("error", "db", `cannot open the database: ${failure.message}`, { path, ...failure });
      return null;
    }
  }

  exec(query: string): void {
    this.guard(query, () => this.db.exec(query));
  }

  run(query: string, ...params: SQLInputValue[]): number {
    return this.guard(query, () => Number(this.db.prepare(query).run(...params).lastInsertRowid));
  }

  all(query: string, ...params: SQLInputValue[]): Record<string, SQLInputValue>[] {
    return this.guard(query, () => this.db.prepare(query).all(...params));
  }

  close(): void {
    this.db.close();
  }

  private guard<T>(query: string, work: () => T): T {
    try {
      return work();
    } catch (err) {
      const failure = details(err);
      log("error", "db", `SQL query failed: ${failure.message}`, { query, ...failure });
      throw new DatabaseError(failure.message);
    }
  }
}
