import type { DatabaseSync, SQLInputValue } from "node:sqlite";
import type { Db, DbStatement } from "./db.ts";

type SqliteStatement = DbStatement & { rows(): unknown[] };

/**
 * Cloudflare D1's interface over a node:sqlite database, with the same trigram FTS5 support.
 * Callers load node:sqlite themselves, so code that never opens a database runs on Node versions without it.
 */
export function sqliteDb(raw: DatabaseSync): Db & { raw: DatabaseSync } {
  const statement = (sql: string, values: unknown[]): SqliteStatement => {
    const rows = () => raw.prepare(sql).all(...(values.map((value) => value ?? null) as SQLInputValue[]));
    return {
      rows,
      bind: (...next) => statement(sql, next),
      all: async <T>() => ({ results: rows() as T[] }),
      first: async <T>() => (rows()[0] as T | undefined) ?? null,
      run: async () => ({ results: rows() }),
    };
  };
  return {
    raw,
    prepare: (sql) => statement(sql, []),
    // Runs without yielding, so batches started together cannot nest one transaction inside another.
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = (statements as SqliteStatement[]).map((item) => ({ results: item.rows() }));
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
