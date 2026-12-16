// A stand-in for Cloudflare D1 backed by node:sqlite, with the same trigram FTS5 support.
import { DatabaseSync, type SQLInputValue } from "node:sqlite";
import type { Db, DbStatement } from "../src/db.ts";

export function sqliteDb(): Db & { raw: DatabaseSync } {
  const raw = new DatabaseSync(":memory:");
  const statement = (sql: string, values: unknown[]): DbStatement => {
    const rows = () => raw.prepare(sql).all(...(values.map((value) => value ?? null) as SQLInputValue[]));
    return {
      bind: (...next) => statement(sql, next),
      all: async <T>() => ({ results: rows() as T[] }),
      first: async <T>() => (rows()[0] as T | undefined) ?? null,
      run: async () => ({ results: rows() }),
    };
  };
  return {
    raw,
    prepare: (sql) => statement(sql, []),
    async batch(statements) {
      raw.exec("BEGIN");
      try {
        const results = [];
        for (const item of statements) results.push(await item.all());
        raw.exec("COMMIT");
        return results;
      } catch (error) {
        raw.exec("ROLLBACK");
        throw error;
      }
    },
  };
}
