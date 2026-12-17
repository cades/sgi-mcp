import { existsSync, mkdirSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join } from "node:path";
import { runCli } from "./cli.ts";
import { createFetchPage, createFetchText, USER_AGENTS } from "./http.ts";
import { sqliteDb } from "./sqlite-db.ts";

const dataHome = process.env.XDG_DATA_HOME || join(homedir(), ".local", "share");
const indexPath = process.env.SGI_INDEX || join(dataHome, "sgi-skill", "index.sqlite");

async function openIndex(create: boolean) {
  if (!create && !existsSync(indexPath)) return null;
  mkdirSync(dirname(indexPath), { recursive: true });
  // Loaded only here, so searching the sites that need no index works on Node versions without node:sqlite.
  const { DatabaseSync } = await import("node:sqlite");
  const raw = new DatabaseSync(indexPath);
  raw.exec("PRAGMA journal_mode = WAL; PRAGMA busy_timeout = 5000;");
  return sqliteDb(raw);
}

process.exitCode = await runCli(process.argv.slice(2), {
  fetchText: createFetchText(fetch, USER_AGENTS.cli),
  fetchPage: createFetchPage(fetch, USER_AGENTS.cli),
  openIndex,
  indexPath,
  out: (text) => process.stdout.write(`${text}\n`),
  err: (text) => process.stderr.write(`${text}\n`),
});
