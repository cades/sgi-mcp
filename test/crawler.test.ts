import assert from "node:assert/strict";
import { test } from "node:test";
import { CRAWL_DEFAULTS, crawlTick } from "../src/crawler.ts";
import { searchIndex } from "../src/db.ts";
import type { PageResponse } from "../src/http.ts";
import type { IndexedSite } from "../src/sources/indexed-site.ts";
import { sqliteDb } from "./sqlite-db.ts";

const ORIGIN = "https://www.sokaglobal.org/cht/";
const SITEMAP = `${ORIGIN}sitemap.xml`;
const FEED = `${ORIGIN}feed.json`;
const HOUR = 3_600_000;
const DAY = 24 * HOUR;

const sitemap = (entries: [string, string][]) =>
  entries.map(([path, lastmod]) => `<url><loc>${ORIGIN}${path}</loc><lastmod>${lastmod}</lastmod></url>`).join("");

function fakeSite(overrides: Partial<IndexedSite> = {}): IndexedSite {
  return {
    id: "sokaglobal",
    label: "測試站",
    sitemapUrl: SITEMAP,
    parserVersion: 1,
    extraUrls: [],
    parseSitemap: (xml) => [...xml.matchAll(/<loc>(.*?)<\/loc><lastmod>(.*?)<\/lastmod>/g)].map(([, url, lastmod]) => ({ url, lastmod })),
    crawlPlan: (url) => (url.includes("skip") ? null : { priority: url.includes("news") ? 9 : url === FEED ? 0 : 1, tier: 1 }),
    parsePage: (url, text) =>
      text.startsWith("LINKS ")
        ? { docs: [], links: text.slice(6).split(" ") }
        : {
            docs: text.split("|").map((part, index) => ({
              refPath: `${url.slice(ORIGIN.length)}${index ? `#${index}` : ""}`,
              url,
              title: `標題${part}`,
              section: null,
              date: null,
              source: null,
              body: `內文${part}`,
            })),
            links: [],
          },
    fetchUrlFor: () => null,
    refPathFor: () => null,
    articleFor: () => null,
    ...overrides,
  };
}

function fakeWeb(pages: Record<string, PageResponse | string>) {
  const calls: { url: string; etag: string | null }[] = [];
  const fetchPage = async (url: string, etag: string | null): Promise<PageResponse> => {
    calls.push({ url, etag });
    const page = pages[url];
    if (page === undefined) return { status: 404, etag: null, text: null };
    if (typeof page !== "string") return page;
    const tag = `"${page.length}"`;
    return etag === tag ? { status: 304, etag: null, text: null } : { status: 200, etag: tag, text: page };
  };
  return { pages, calls, fetchPage };
}

function harness(web: ReturnType<typeof fakeWeb>, site = fakeSite()) {
  const db = sqliteDb();
  const sleeps: number[] = [];
  let now = DAY * 100;
  return {
    db,
    sleeps,
    advance: (ms: number) => (now += ms),
    tick: (options = {}) => crawlTick(db, [site], web.fetchPage, { now, sleep: async (ms) => void sleeps.push(ms), ...options }),
    titles: async (query: string) => (await searchIndex(db, site.id, query, 1, 50)).hits.map((hit) => hit.title).sort(),
    page: (url: string) => db.raw.prepare("SELECT * FROM pages WHERE url = ?").get(url) as Record<string, unknown> | undefined,
  };
}

test("第一次執行只讀 sitemap；不索引的網址不進排程，sitemap 外的來源也排進去", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"], ["skip.html", "2026-01-01"]]), [FEED]: "q1|q2" });
  const h = harness(web, fakeSite({ extraUrls: [FEED] }));
  assert.deepEqual(await h.tick(), { action: "sitemap", site: "sokaglobal", outcome: "sitemap 有 1 個網址" });
  assert.deepEqual(web.calls.map((call) => call.url), [SITEMAP]);
  assert.equal(h.page(`${ORIGIN}skip.html`), undefined);
  assert.equal(h.page(FEED)?.origin, "extra");
});

test("之後每次照優先順序抓幾頁，每頁之間等一秒，抓完就能查到", async () => {
  const web = fakeWeb({
    [SITEMAP]: sitemap([["news.html", "2026-01-01"], ["a.html", "2026-01-01"], ["b.html", "2026-01-01"]]),
    [FEED]: "q1|q2",
    [`${ORIGIN}a.html`]: "A",
    [`${ORIGIN}b.html`]: "B",
    [`${ORIGIN}news.html`]: "N",
  });
  const h = harness(web, fakeSite({ extraUrls: [FEED] }));
  await h.tick();
  const report = await h.tick({ pagesPerRun: 3 });
  assert.deepEqual(report, {
    action: "pages",
    pages: [
      { url: FEED, outcome: "2 筆" },
      { url: `${ORIGIN}a.html`, outcome: "1 筆" },
      { url: `${ORIGIN}b.html`, outcome: "1 筆" },
    ],
  });
  assert.deepEqual(h.sleeps, [CRAWL_DEFAULTS.delayMs, CRAWL_DEFAULTS.delayMs]);
  assert.deepEqual(await h.titles("內文"), ["標題A", "標題B", "標題q1", "標題q2"]);
  await h.tick({ pagesPerRun: 3 });
  assert.deepEqual(await h.tick(), { action: "pages", pages: [] });
});

test("隔天 sitemap 變了：lastmod 變的頁帶 ETag 重抓，沒變回 304 就保留；不在 sitemap 的頁連同索引刪掉", async () => {
  const web = fakeWeb({
    [SITEMAP]: sitemap([["a.html", "2026-01-01"], ["b.html", "2026-01-01"], ["c.html", "2026-01-01"]]),
    [`${ORIGIN}a.html`]: "A",
    [`${ORIGIN}b.html`]: "B",
    [`${ORIGIN}c.html`]: "C",
  });
  const h = harness(web);
  await h.tick();
  await h.tick({ pagesPerRun: 10 });

  web.pages[SITEMAP] = sitemap([["a.html", "2026-02-01"], ["b.html", "2026-02-01"]]);
  web.pages[`${ORIGIN}b.html`] = "B2";
  h.advance(DAY);
  web.calls.length = 0;
  assert.equal((await h.tick()).action, "sitemap");
  assert.deepEqual(await h.titles("內文"), ["標題A", "標題B"]);
  assert.deepEqual(await h.tick({ pagesPerRun: 10 }), {
    action: "pages",
    pages: [
      { url: `${ORIGIN}a.html`, outcome: "沒有變" },
      { url: `${ORIGIN}b.html`, outcome: "1 筆" },
    ],
  });
  assert.equal(web.calls.find((call) => call.url === `${ORIGIN}a.html`)?.etag, '"1"');
  assert.deepEqual(await h.titles("內文"), ["標題A", "標題B2"]);
});

test("sitemap 沒變（304）就只記下檢查時間，不排任何頁", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"]]), [`${ORIGIN}a.html`]: "A" });
  const h = harness(web);
  await h.tick();
  await h.tick({ pagesPerRun: 10 });
  h.advance(DAY);
  assert.deepEqual(await h.tick(), { action: "sitemap", site: "sokaglobal", outcome: "sitemap 沒有變" });
  assert.deepEqual(await h.tick(), { action: "pages", pages: [] });
});

test("網頁 404 就從索引移除；其他錯誤記下次數，越晚重試", async () => {
  const web = fakeWeb({
    [SITEMAP]: sitemap([["gone.html", "2026-01-01"], ["flaky.html", "2026-01-01"]]),
    [`${ORIGIN}flaky.html`]: { status: 503, etag: null, text: null },
  });
  const h = harness(web);
  await h.tick();
  const report = await h.tick({ pagesPerRun: 10 });
  assert.deepEqual(report, {
    action: "pages",
    pages: [
      { url: `${ORIGIN}flaky.html`, outcome: "失敗：HTTP 503" },
      { url: `${ORIGIN}gone.html`, outcome: "網頁已不存在，已移除" },
    ],
  });
  assert.equal(h.page(`${ORIGIN}gone.html`), undefined);
  assert.equal(h.page(`${ORIGIN}flaky.html`)?.failures, 1);
  assert.deepEqual(await h.tick(), { action: "pages", pages: [] });
  h.advance(CRAWL_DEFAULTS.retryAfterMs);
  await h.tick();
  assert.equal(h.page(`${ORIGIN}flaky.html`)?.failures, 2);
  h.advance(CRAWL_DEFAULTS.retryAfterMs);
  assert.deepEqual(await h.tick(), { action: "pages", pages: [] });
});

test("sitemap 抓不到：一小時後才重試，這段時間照樣抓頁", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"]]), [`${ORIGIN}a.html`]: "A" });
  const h = harness(web);
  await h.tick();
  h.advance(DAY);
  const saved = web.pages[SITEMAP];
  web.pages[SITEMAP] = { status: 500, etag: null, text: null };
  assert.deepEqual(await h.tick(), { action: "sitemap", site: "sokaglobal", outcome: "失敗：sitemap 回應 HTTP 500" });
  h.advance(60_000);
  assert.equal((await h.tick()).action, "pages");
  web.pages[SITEMAP] = saved;
  h.advance(HOUR);
  assert.equal((await h.tick()).action, "sitemap");
});

test("sitemap 突然少掉一半以上，可能是壞掉的檔，先不刪舊頁", async () => {
  const many = Array.from({ length: 10 }, (_, i): [string, string] => [`${i}.html`, "2026-01-01"]);
  const web = fakeWeb({ [SITEMAP]: sitemap(many) });
  const h = harness(web);
  await h.tick();
  web.pages[SITEMAP] = sitemap(many.slice(0, 3));
  h.advance(DAY);
  const report = await h.tick();
  assert.equal(report.action === "sitemap" && report.outcome, "sitemap 有 3 個網址，比上次少一半以上，這次先不刪舊頁");
  assert.ok(h.page(`${ORIGIN}9.html`));
});

test("parser 版本更新：不帶 ETag 全部重抓", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"]]), [`${ORIGIN}a.html`]: "A" });
  const h = harness(web);
  await h.tick();
  await h.tick();
  web.calls.length = 0;
  const run = (options = {}) => crawlTick(h.db, [fakeSite({ parserVersion: 2 })], web.fetchPage, { now: DAY * 100 + 60_000, sleep: async () => {}, ...options });
  assert.equal((await run()).action, "sitemap");
  assert.deepEqual(await run(), { action: "pages", pages: [{ url: `${ORIGIN}a.html`, outcome: "1 筆" }] });
  assert.deepEqual(web.calls.map((call) => call.etag), [null, null]);
});

test("列表頁找到的連結也排進去抓；sitemap 外的頁一週後再檢查一次", async () => {
  const web = fakeWeb({
    [SITEMAP]: sitemap([["a.html", "2026-01-01"]]),
    [FEED]: `LINKS ${ORIGIN}theme-1.html ${ORIGIN}skip-me.html`,
    [`${ORIGIN}a.html`]: "A",
    [`${ORIGIN}theme-1.html`]: "T",
  });
  const h = harness(web, fakeSite({ extraUrls: [FEED] }));
  await h.tick();
  await h.tick({ pagesPerRun: 10 });
  assert.equal(h.page(`${ORIGIN}theme-1.html`)?.origin, "link");
  assert.equal(h.page(`${ORIGIN}skip-me.html`), undefined);
  await h.tick({ pagesPerRun: 10 });
  assert.deepEqual(await h.titles("內文"), ["標題A", "標題T"]);
  h.advance(CRAWL_DEFAULTS.recheckEveryMs);
  web.calls.length = 0;
  await h.tick();
  await h.tick({ pagesPerRun: 10 });
  assert.deepEqual(web.calls.map((call) => call.url).sort(), [SITEMAP, FEED, `${ORIGIN}theme-1.html`].sort());
});

test("D1 不給寫（例如每日額度用完）：在發出任何請求之前就停下，不會每分鐘重抓網站", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"]]), [`${ORIGIN}a.html`]: "A" });
  const h = harness(web);
  await h.tick();
  web.calls.length = 0;
  const refuseWrites = new Proxy(h.db, {
    get(target, key) {
      if (key !== "prepare") return Reflect.get(target, key);
      return (sql: string) => {
        if (!/^\s*(UPDATE|INSERT INTO (sites|pages|docs) )/.test(sql)) return target.prepare(sql);
        const refuse = async () => {
          throw new Error("Your account has exceeded D1's free tier daily row write limit.");
        };
        const statement = { bind: () => statement, all: refuse, first: refuse, run: refuse };
        return statement;
      };
    },
  });
  const run = () => crawlTick(refuseWrites, [fakeSite()], web.fetchPage, { now: DAY * 100 + 60_000, sleep: async () => {} });
  await assert.rejects(run(), /daily row write limit/);
  h.advance(DAY);
  await assert.rejects(
    crawlTick(refuseWrites, [fakeSite()], web.fetchPage, { now: DAY * 102, sleep: async () => {} }),
    /daily row write limit/,
  );
  assert.deepEqual(web.calls, []);
});

test("認領中的頁不會被重疊的下一次執行再抓一次", async () => {
  const web = fakeWeb({ [SITEMAP]: sitemap([["a.html", "2026-01-01"], ["b.html", "2026-01-01"]]) });
  const h = harness(web);
  await h.tick();
  h.db.raw.exec(`UPDATE pages SET due_at = ${DAY * 100 + CRAWL_DEFAULTS.retryAfterMs} WHERE url = '${ORIGIN}a.html'`);
  const report = await h.tick({ pagesPerRun: 10 });
  assert.deepEqual(report.action === "pages" && report.pages.map((page) => page.url), [`${ORIGIN}b.html`]);
});
