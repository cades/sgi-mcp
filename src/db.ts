/** The part of Cloudflare's D1Database this server uses, so tests can run on node:sqlite. */
export interface DbStatement {
  bind(...values: unknown[]): DbStatement;
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>;
  first<T = Record<string, unknown>>(): Promise<T | null>;
  run(): Promise<unknown>;
}

export interface Db {
  prepare(sql: string): DbStatement;
  batch(statements: DbStatement[]): Promise<unknown[]>;
}

const SCHEMA = [
  `CREATE TABLE IF NOT EXISTS sites (
    id TEXT PRIMARY KEY,
    sitemap_etag TEXT,
    checked_at INTEGER NOT NULL DEFAULT 0,
    retry_at INTEGER,
    parser_version INTEGER NOT NULL DEFAULT 0
  )`,
  `CREATE TABLE IF NOT EXISTS pages (
    url TEXT PRIMARY KEY,
    site TEXT NOT NULL,
    origin TEXT NOT NULL,
    lastmod TEXT,
    etag TEXT,
    priority INTEGER NOT NULL,
    tier INTEGER NOT NULL,
    due_at INTEGER,
    fetched_at INTEGER,
    failures INTEGER NOT NULL DEFAULT 0
  )`,
  "CREATE INDEX IF NOT EXISTS pages_due ON pages(priority, due_at) WHERE due_at IS NOT NULL",
  "CREATE INDEX IF NOT EXISTS pages_site ON pages(site, origin)",
  `CREATE TABLE IF NOT EXISTS docs (
    id INTEGER PRIMARY KEY,
    key TEXT NOT NULL UNIQUE,
    page_url TEXT NOT NULL,
    site TEXT NOT NULL,
    tier INTEGER NOT NULL,
    url TEXT NOT NULL,
    title TEXT NOT NULL,
    section TEXT,
    date TEXT,
    source TEXT,
    body TEXT NOT NULL,
    hash TEXT NOT NULL
  )`,
  "CREATE INDEX IF NOT EXISTS docs_page ON docs(page_url)",
  "CREATE INDEX IF NOT EXISTS docs_site ON docs(site)",
  "CREATE VIRTUAL TABLE IF NOT EXISTS docs_fts USING fts5(title, body, content='docs', content_rowid='id', tokenize='trigram')",
  // Large leaf pages: the default 1000 bytes makes each document cost about ten rows written, and free D1 allows 100,000 a day.
  "INSERT INTO docs_fts(docs_fts, rank) SELECT 'pgsz', 32000 WHERE NOT EXISTS (SELECT 1 FROM docs_fts_config WHERE k = 'pgsz')",
  `CREATE TRIGGER IF NOT EXISTS docs_ai AFTER INSERT ON docs BEGIN
    INSERT INTO docs_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
  END`,
  `CREATE TRIGGER IF NOT EXISTS docs_ad AFTER DELETE ON docs BEGIN
    INSERT INTO docs_fts(docs_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
  END`,
  `CREATE TRIGGER IF NOT EXISTS docs_au AFTER UPDATE ON docs BEGIN
    INSERT INTO docs_fts(docs_fts, rowid, title, body) VALUES ('delete', old.id, old.title, old.body);
    INSERT INTO docs_fts(rowid, title, body) VALUES (new.id, new.title, new.body);
  END`,
];

export const ensureSchema = (db: Db) => db.batch(SCHEMA.map((sql) => db.prepare(sql)));

export type StoredDoc = {
  key: string;
  url: string;
  title: string;
  section: string | null;
  date: string | null;
  source: string | null;
  body: string;
};

async function sha1(text: string) {
  const digest = await crypto.subtle.digest("SHA-1", new TextEncoder().encode(text));
  return [...new Uint8Array(digest)].map((byte) => byte.toString(16).padStart(2, "0")).join("");
}

/** Statements that make the page's documents exactly `docs`; unchanged documents are not rewritten. */
export async function replacePageDocs(db: Db, site: string, pageUrl: string, tier: number, docs: StoredDoc[]) {
  const rows = await Promise.all(docs.map(async (doc) => ({ ...doc, hash: await sha1(doc.body) })));
  const json = JSON.stringify(rows);
  return [
    db
      .prepare("DELETE FROM docs WHERE page_url = ?1 AND key NOT IN (SELECT value ->> 'key' FROM json_each(?2))")
      .bind(pageUrl, json),
    db
      .prepare(
        `INSERT INTO docs (key, page_url, site, tier, url, title, section, date, source, body, hash)
         SELECT value ->> 'key', ?1, ?2, ?3, value ->> 'url', value ->> 'title', value ->> 'section', value ->> 'date',
                value ->> 'source', value ->> 'body', value ->> 'hash'
         FROM json_each(?4) WHERE true
         ON CONFLICT (key) DO UPDATE SET
           page_url = excluded.page_url, site = excluded.site, tier = excluded.tier, url = excluded.url,
           title = excluded.title, section = excluded.section, date = excluded.date, source = excluded.source,
           body = excluded.body, hash = excluded.hash
         WHERE docs.hash IS NOT excluded.hash OR docs.title IS NOT excluded.title OR docs.url IS NOT excluded.url
            OR docs.section IS NOT excluded.section OR docs.date IS NOT excluded.date
            OR docs.source IS NOT excluded.source OR docs.tier IS NOT excluded.tier`,
      )
      .bind(pageUrl, site, tier, json),
  ];
}

export const deletePageDocs = (db: Db, pageUrl: string) => db.prepare("DELETE FROM docs WHERE page_url = ?").bind(pageUrl);

/** The trigram index only helps terms of 3 or more characters; shorter ones are checked row by row. */
const INDEXED_TERM_CHARS = 3;
const EXCERPT_BEFORE = 40;
const EXCERPT_CHARS = 160;

export type IndexHit = StoredDoc & { tier: number };
export type IndexSearch = { hits: (Omit<IndexHit, "body"> & { excerpt: string })[]; hasMore: boolean };

const ftsPhrase = (term: string) => `"${term.replaceAll('"', '""')}"`;

export async function searchIndex(db: Db, site: string, query: string, page: number, pageSize: number): Promise<IndexSearch> {
  const terms = [...new Set(query.split(/\s+/).filter(Boolean))];
  const long = terms.filter((term) => [...term].length >= INDEXED_TERM_CHARS);
  const short = terms.filter((term) => [...term].length < INDEXED_TERM_CHARS);
  const values: unknown[] = [site, terms[0]];
  const placeholder = (value: unknown) => `?${values.push(value)}`;

  const where = ["d.site = ?1"];
  if (long.length) {
    where.push(`d.id IN (SELECT rowid FROM docs_fts WHERE docs_fts MATCH ${placeholder(long.map(ftsPhrase).join(" AND "))})`);
  }
  for (const term of short) {
    const p = placeholder(term);
    where.push(`(instr(d.title, ${p}) > 0 OR instr(d.body, ${p}) > 0)`);
  }
  const termParams = terms.map(placeholder);
  const inTitle = termParams.map((p) => `(instr(d.title, ${p}) > 0)`).join(" + ");
  const occurrences = termParams.map((p) => `(length(d.body) - length(replace(d.body, ${p}, ''))) / length(${p})`).join(" + ");

  const sql = `
    SELECT min(d.key) AS key, d.url, d.title, d.section, d.date, d.source, d.tier,
      substr(d.body, max(1, instr(d.body, ?2) - ${EXCERPT_BEFORE}), ${EXCERPT_CHARS}) AS excerpt,
      ${inTitle} AS in_title,
      ${occurrences} AS hits
    FROM docs d
    WHERE ${where.join(" AND ")}
    GROUP BY d.hash
    ORDER BY in_title DESC, d.tier, hits DESC, d.date DESC, key
    LIMIT ${placeholder(pageSize + 1)} OFFSET ${placeholder((page - 1) * pageSize)}`;

  const { results } = await db
    .prepare(sql)
    .bind(...values)
    .all<IndexHit & { excerpt: string; in_title: number; hits: number }>();
  const hits = results.slice(0, pageSize).map(({ key, url, title, section, date, source, tier, excerpt }) => ({
    key,
    url,
    title,
    section,
    date,
    source,
    tier,
    excerpt,
  }));
  return { hits, hasMore: results.length > pageSize };
}

export type IndexStatus = { checked: boolean; pending: number };

export async function indexStatus(db: Db, site: string, now: number): Promise<IndexStatus> {
  const [checked, pending] = await db.batch([
    db.prepare("SELECT checked_at FROM sites WHERE id = ?").bind(site),
    db.prepare("SELECT count(*) AS n FROM pages WHERE site = ? AND due_at <= ?").bind(site, now),
  ]);
  const firstRow = (result: unknown) => (result as { results: Record<string, number>[] }).results[0];
  return { checked: (firstRow(checked)?.checked_at ?? 0) > 0, pending: firstRow(pending)?.n ?? 0 };
}
