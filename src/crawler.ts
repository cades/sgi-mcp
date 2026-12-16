import { type Db, deletePageDocs, ensureSchema, replacePageDocs } from "./db.ts";
import type { FetchPage } from "./http.ts";
import type { IndexedSite } from "./sources/indexed-site.ts";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

export const CRAWL_DEFAULTS = {
  /** Free Workers get about 10 ms of CPU per run; parsing a page costs roughly 1 ms. */
  pagesPerRun: 5,
  /** Both sites ask AI crawlers for one request per second. */
  delayMs: 1000,
  sitemapEveryMs: DAY,
  /** Pages outside the sitemap have no lastmod, so they are checked again on this schedule (ETag makes it cheap). */
  recheckEveryMs: 7 * DAY,
  retryAfterMs: 10 * MINUTE,
  maxRetryAfterMs: 7 * DAY,
  sitemapRetryAfterMs: HOUR,
};

export type CrawlOptions = typeof CRAWL_DEFAULTS & { now: number; sleep: (ms: number) => Promise<void> };

export type TickReport =
  | { action: "sitemap"; site: string; outcome: string }
  | { action: "pages"; pages: { url: string; outcome: string }[] };

type SiteRow = { id: string; sitemap_etag: string | null; checked_at: number; retry_at: number | null; parser_version: number };
type PageRow = { url: string; site: string; origin: string; etag: string | null; failures: number };

const errorMessage = (error: unknown) => (error instanceof Error ? error.message : String(error));

/** One scheduled run: refresh one stale sitemap, or else fetch the pages that are due. */
export async function crawlTick(db: Db, sites: IndexedSite[], fetchPage: FetchPage, options: Partial<CrawlOptions> = {}): Promise<TickReport> {
  const opts: CrawlOptions = { ...CRAWL_DEFAULTS, now: Date.now(), sleep: (ms) => new Promise((resolve) => setTimeout(resolve, ms)), ...options };
  await ensureSchema(db);

  const { results: states } = await db.prepare("SELECT id, sitemap_etag, checked_at, retry_at, parser_version FROM sites").all<SiteRow>();
  for (const site of sites) {
    const state = states.find((row) => row.id === site.id);
    const versionChanged = (state?.parser_version ?? 0) !== site.parserVersion;
    const due = !state || (state.retry_at !== null ? state.retry_at <= opts.now : versionChanged || state.checked_at <= opts.now - opts.sitemapEveryMs);
    if (due) {
      // Claim the retry before any request, so a run cut short (CPU limit, D1 write quota) cannot refetch every minute.
      await db
        .prepare("INSERT INTO sites (id, retry_at) VALUES (?1, ?2) ON CONFLICT (id) DO UPDATE SET retry_at = ?2")
        .bind(site.id, opts.now + opts.sitemapRetryAfterMs)
        .run();
      const outcome = await refreshSitemap(db, site, state, versionChanged, fetchPage, opts).catch(
        (error) => `失敗：${errorMessage(error)}`,
      );
      return { action: "sitemap", site: site.id, outcome };
    }
  }

  // Claiming pages before fetching them keeps overlapping runs apart and stops at once when D1 refuses writes.
  const { results: claimed } = await db
    .prepare(
      `UPDATE pages SET due_at = ?3 WHERE url IN (
         SELECT url FROM pages WHERE due_at IS NOT NULL AND due_at <= ?1 ORDER BY priority, due_at, url LIMIT ?2
       ) RETURNING url, site, origin, etag, failures, priority`,
    )
    .bind(opts.now, opts.pagesPerRun, opts.now + opts.retryAfterMs)
    .all<PageRow & { priority: number }>();
  const due = claimed.sort((a, b) => a.priority - b.priority || a.url.localeCompare(b.url));
  const pages: { url: string; outcome: string }[] = [];
  for (const [index, page] of due.entries()) {
    if (index > 0) await opts.sleep(opts.delayMs);
    const site = sites.find((candidate) => candidate.id === page.site);
    pages.push({ url: page.url, outcome: await crawlPage(db, site, page, fetchPage, opts) });
  }
  return { action: "pages", pages };
}

const upsertPages = (db: Db, siteId: string, origin: string, rows: object[], dueAt: number) =>
  db
    .prepare(
      `INSERT INTO pages (url, site, origin, lastmod, priority, tier, due_at)
       SELECT value ->> 'url', ?1, ?2, value ->> 'lastmod', value ->> 'priority', value ->> 'tier', ?4
       FROM json_each(?3) WHERE true
       ON CONFLICT (url) DO UPDATE SET
         origin = CASE WHEN ?2 = 'sitemap' THEN 'sitemap' ELSE pages.origin END,
         priority = excluded.priority, tier = excluded.tier,
         lastmod = CASE WHEN ?2 = 'sitemap' THEN excluded.lastmod ELSE pages.lastmod END,
         due_at = CASE WHEN ?2 = 'sitemap' AND pages.lastmod IS NOT excluded.lastmod THEN min(coalesce(pages.due_at, ?4), ?4)
                       ELSE pages.due_at END
       WHERE pages.priority IS NOT excluded.priority OR pages.tier IS NOT excluded.tier
          OR (?2 = 'sitemap' AND (pages.origin != 'sitemap' OR pages.lastmod IS NOT excluded.lastmod))`,
    )
    .bind(siteId, origin, JSON.stringify(rows), dueAt);

async function refreshSitemap(db: Db, site: IndexedSite, state: SiteRow | undefined, versionChanged: boolean, fetchPage: FetchPage, opts: CrawlOptions) {
  const response = await fetchPage(site.sitemapUrl, versionChanged ? null : (state?.sitemap_etag ?? null));
  const markChecked = (etag: string | null) =>
    db
      .prepare(
        `INSERT INTO sites (id, sitemap_etag, checked_at, retry_at, parser_version) VALUES (?1, ?2, ?3, NULL, ?4)
         ON CONFLICT (id) DO UPDATE SET sitemap_etag = ?2, checked_at = ?3, retry_at = NULL, parser_version = ?4`,
      )
      .bind(site.id, etag, opts.now, site.parserVersion);

  if (response.status === 304) {
    await markChecked(state?.sitemap_etag ?? null).run();
    return "sitemap 沒有變";
  }
  if (response.text === null) throw new Error(`sitemap 回應 HTTP ${response.status}`);

  const planned = site
    .parseSitemap(response.text)
    .flatMap((entry) => {
      const plan = site.crawlPlan(entry.url);
      return plan ? [{ url: entry.url, lastmod: entry.lastmod, ...plan }] : [];
    });
  if (planned.length === 0) throw new Error("sitemap 裡沒有可以索引的網址");
  const known = await db
    .prepare("SELECT count(*) AS n FROM pages WHERE site = ? AND origin = 'sitemap'")
    .bind(site.id)
    .first<{ n: number }>();
  const shrankTooMuch = planned.length < (known?.n ?? 0) / 2;

  const extras = site.extraUrls.flatMap((url) => {
    const plan = site.crawlPlan(url);
    return plan ? [{ url, lastmod: null, ...plan }] : [];
  });
  const listed = JSON.stringify(planned.map(({ url }) => url));
  const gone = `SELECT url FROM pages WHERE site = ?1 AND origin = 'sitemap' AND url NOT IN (SELECT value FROM json_each(?2))`;

  await db.batch([
    ...(versionChanged ? [db.prepare("UPDATE pages SET due_at = ?2, etag = NULL WHERE site = ?1").bind(site.id, opts.now)] : []),
    upsertPages(db, site.id, "sitemap", planned, opts.now),
    upsertPages(db, site.id, "extra", extras, opts.now),
    ...(shrankTooMuch
      ? []
      : [
          db.prepare(`DELETE FROM docs WHERE page_url IN (${gone})`).bind(site.id, listed),
          db.prepare(`DELETE FROM pages WHERE url IN (${gone})`).bind(site.id, listed),
        ]),
    markChecked(response.etag),
  ]);
  return shrankTooMuch
    ? `sitemap 有 ${planned.length} 個網址，比上次少一半以上，這次先不刪舊頁`
    : `sitemap 有 ${planned.length} 個網址`;
}

async function crawlPage(db: Db, site: IndexedSite | undefined, page: PageRow, fetchPage: FetchPage, opts: CrawlOptions) {
  const plan = site?.crawlPlan(page.url);
  if (!site || !plan) {
    await db.batch([deletePageDocs(db, page.url), db.prepare("DELETE FROM pages WHERE url = ?").bind(page.url)]);
    return "不再索引，已移除";
  }
  const nextDue = page.origin === "sitemap" ? null : opts.now + opts.recheckEveryMs;
  const markFetched = (etag: string | null) =>
    db
      .prepare("UPDATE pages SET etag = ?2, fetched_at = ?3, due_at = ?4, failures = 0 WHERE url = ?1")
      .bind(page.url, etag, opts.now, nextDue);

  try {
    const response = await fetchPage(page.url, page.etag);
    if (response.status === 304) {
      await markFetched(page.etag).run();
      return "沒有變";
    }
    if (response.status === 404 || response.status === 410) {
      await db.batch([deletePageDocs(db, page.url), db.prepare("DELETE FROM pages WHERE url = ?").bind(page.url)]);
      return "網頁已不存在，已移除";
    }
    if (response.text === null) throw new Error(`HTTP ${response.status}`);

    const parsed = site.parsePage(page.url, response.text);
    const docs = parsed.docs.map(({ refPath, ...doc }) => ({ ...doc, key: `${site.id}/${refPath}` }));
    const links = parsed.links.flatMap((url) => {
      const linkPlan = site.crawlPlan(url);
      return linkPlan ? [{ url, lastmod: null, ...linkPlan }] : [];
    });
    await db.batch([
      ...(await replacePageDocs(db, site.id, page.url, plan.tier, docs)),
      ...(links.length ? [upsertPages(db, site.id, "link", links, opts.now)] : []),
      markFetched(response.etag),
    ]);
    return `${docs.length} 筆`;
  } catch (error) {
    const failures = page.failures + 1;
    const retryAfter = Math.min(opts.retryAfterMs * 2 ** (failures - 1), opts.maxRetryAfterMs);
    await db
      .prepare("UPDATE pages SET failures = ?2, due_at = ?3 WHERE url = ?1")
      .bind(page.url, failures, opts.now + retryAfter)
      .run();
    return `失敗：${errorMessage(error)}`;
  }
}
