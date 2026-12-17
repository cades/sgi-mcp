import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { type CliDeps, runCli } from "../src/cli.ts";
import type { Db } from "../src/db.ts";
import type { FetchText, PageResponse } from "../src/http.ts";
import type { IndexedSite } from "../src/sources/indexed-site.ts";
import { sqliteDb } from "./sqlite-db.ts";

const fixture = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");

const ORIGIN = "https://www.sokaglobal.org/cht/";

/** A one-page site: the sitemap lists two articles, each with a title and a body. */
const tinySite: IndexedSite = {
  id: "sokaglobal",
  label: "創價學會全球網",
  sitemapUrl: `${ORIGIN}sitemap.xml`,
  parserVersion: 1,
  extraUrls: [],
  parseSitemap: (xml) => xml.split(" ").map((url) => ({ url, lastmod: "2026-12-01" })),
  crawlPlan: () => ({ priority: 1, tier: 1 }),
  parsePage: (url, text) => ({
    docs: [{ refPath: url.slice(ORIGIN.length), url, title: text, section: null, date: null, source: null, body: `${text}的內文` }],
    links: [],
  }),
  fetchUrlFor: () => null,
  refPathFor: () => null,
  articleFor: () => null,
};

const tinyWeb: Record<string, string> = {
  [`${ORIGIN}sitemap.xml`]: `${ORIGIN}a.html ${ORIGIN}b.html`,
  [`${ORIGIN}a.html`]: "人間革命的故事",
  [`${ORIGIN}b.html`]: "希望的哲學",
};

function harness(options: { routes?: [string, string][]; indexBuilt?: boolean } = {}) {
  const out: string[] = [];
  const err: string[] = [];
  const requested: string[] = [];
  const sleeps: number[] = [];
  let index: (Db & { raw: unknown }) | null = options.indexBuilt ? sqliteDb() : null;
  const fetchText: FetchText = async (url) => {
    requested.push(url);
    const route = options.routes?.find(([fragment]) => url.includes(fragment));
    if (!route) throw new Error(`沒有假頁面：${url}`);
    return fixture(route[1]);
  };
  const deps: CliDeps = {
    fetchText,
    fetchPage: async (url): Promise<PageResponse> => {
      requested.push(url);
      const text = tinyWeb[url];
      return text === undefined ? { status: 404, etag: null, text: null } : { status: 200, etag: null, text };
    },
    openIndex: async (create) => {
      if (!index && create) index = sqliteDb();
      return index;
    },
    indexPath: "/home/someone/.local/share/sgi-skill/index.sqlite",
    sites: [tinySite],
    sleep: async (ms) => void sleeps.push(ms),
    out: (text) => out.push(text),
    err: (text) => err.push(text),
  };
  const run = (...argv: string[]) => runCli(argv, deps);
  const json = () => JSON.parse(out.at(-1) ?? "null");
  return { run, json, out, err, requested, sleeps };
}

test("search：跟 MCP 工具一樣回 JSON；多個字詞合成一個查詢", async () => {
  const h = harness({ routes: [["/letter/", "sgilibrary/gosho-search.html"]] });
  assert.equal(await h.run("search", "測試詞", "前文", "--sources", "gosho"), 0);
  const result = h.json();
  assert.equal(result.query, "測試詞 前文");
  assert.equal(result.sources[0].source, "御書");
  assert.deepEqual(result.results[0].refs, ["gosho/1/36", "gosho/1/37"]);
  assert.deepEqual(h.err, []);
});

test("search：沒建本機索引時，兩個要索引的網站標示沒有索引，其他來源照查", async () => {
  const h = harness({ routes: [["/letter/", "sgilibrary/gosho-search.html"]] });
  assert.equal(await h.run("search", "測試詞", "--sources", "gosho,sokaglobal"), 0);
  const [gosho, sokaglobal] = h.json().sources;
  assert.equal(gosho.source, "御書");
  assert.match(sokaglobal.index, /沒有建這個網站的索引/);
});

test("read 和 define：參數跟 MCP 工具一樣", async () => {
  const h = harness({
    routes: [
      ["letter_detail/36", "sgilibrary/gosho-page.html"],
      ["/dictionary/", "sgilibrary/dictionary-search.html"],
    ],
  });
  assert.equal(await h.run("read", "gosho/1/36"), 0);
  assert.equal(h.json().ref, "gosho/1/36");
  assert.equal(await h.run("define", "一念三千", "--page", "1"), 0);
  assert.equal(h.json().term, "一念三千");
});

test("define：詞裡有空格時整個拿去查，不會只查第一段", async () => {
  const h = harness({ routes: [["/dictionary/", "sgilibrary/dictionary-search.html"]] });
  assert.equal(await h.run("define", "南無", "妙法蓮華經"), 0);
  assert.equal(h.json().term, "南無 妙法蓮華經");
});

test("輸入不合格：不連網，錯誤寫到 stderr，結束碼 1", async () => {
  const h = harness();
  assert.equal(await h.run("search", "一"), 1);
  assert.equal(await h.run("search", "人間革命", "--sources", "wikipedia"), 1);
  assert.equal(await h.run("read", "gosho/1/36", "--part", "abc"), 1);
  assert.equal(await h.run("define"), 1);
  assert.deepEqual(h.requested, []);
  assert.deepEqual(h.out, []);
  assert.equal(h.err.length, 4);
});

test("查詢失敗（例如看不懂 ref）：訊息寫到 stderr，結束碼 1", async () => {
  const h = harness();
  assert.equal(await h.run("read", "wikipedia/1"), 1);
  assert.match(h.err.join(""), /看不懂/);
});

test("沒有指令、help 或不認得的指令：印用法", async () => {
  const h = harness();
  assert.equal(await h.run(), 0);
  assert.match(h.out.join(""), /search/);
  assert.equal(await h.run("--help"), 0);
  assert.equal(await h.run("fly"), 1);
  assert.match(h.err.join(""), /search/);
});

test("index：一直抓到沒有到期的頁，請求之間至少隔 1 秒，最後印各站狀態", async () => {
  const h = harness();
  assert.equal(await h.run("index"), 0);
  assert.deepEqual(h.requested, [`${ORIGIN}sitemap.xml`, `${ORIGIN}a.html`, `${ORIGIN}b.html`]);
  assert.ok(h.sleeps.length >= h.requested.length - 1);
  assert.ok(h.sleeps.every((ms) => ms >= 1000));
  assert.deepEqual(h.json().sites, [{ source: "創價學會全球網", docs: 2, pending: 0, built: true }]);

  assert.equal(await h.run("search", "人間革命", "--sources", "sokaglobal"), 0);
  const result = h.json();
  assert.equal(result.sources[0].index, undefined);
  assert.deepEqual(result.results[0].refs, ["sokaglobal/a.html"]);
});

test("status：沒建索引時說沒有；建好後列出每站幾篇、還有幾頁沒抓", async () => {
  const h = harness();
  assert.equal(await h.run("status"), 0);
  assert.deepEqual(h.json(), { index: "/home/someone/.local/share/sgi-skill/index.sqlite", built: false });
  await h.run("index");
  assert.equal(await h.run("status"), 0);
  assert.deepEqual(h.json().sites, [{ source: "創價學會全球網", docs: 2, pending: 0, built: true }]);
});
