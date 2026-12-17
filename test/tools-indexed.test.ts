import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { ensureSchema, replacePageDocs } from "../src/db.ts";
import type { FetchText } from "../src/http.ts";
import { parseRef } from "../src/refs.ts";
import { read, search } from "../src/tools.ts";
import { sqliteDb } from "./sqlite-db.ts";

const noWeb: FetchText = async (url) => {
  throw new Error(`不該連網：${url}`);
};

async function indexedDb() {
  const db = sqliteDb();
  await ensureSchema(db);
  const url = "https://www.daisakuikeda.org/cht/main/philos/buddhist/buddh-01.html";
  await db.batch(
    await replacePageDocs(db, "daisakuikeda", url, 1, [
      {
        key: "daisakuikeda/main/philos/buddhist/buddh-01.html",
        url,
        title: "佛教的人間主義",
        section: "思想 › 佛法",
        date: "2006-09-24",
        source: "《聖教新聞》",
        body: "第一段。\n人間革命的意思是\n第三段。",
      },
    ]),
  );
  return db;
}

test("查自己的索引：回標題、出處、摘要、ref 和原網址；不連網", async () => {
  const db = await indexedDb();
  db.raw.exec("INSERT INTO sites (id, checked_at) VALUES ('daisakuikeda', 1)");
  const result = await search(noWeb, { query: "人間革命", sources: ["daisakuikeda"] }, db);
  assert.deepEqual(result.sources, [{ source: "池田大作官方網站", has_more: false }]);
  assert.deepEqual(result.results, [
    {
      source: "池田大作官方網站",
      category: "官方指導",
      title: "佛教的人間主義",
      section: "思想 › 佛法",
      date: "2006-09-24",
      published_in: "《聖教新聞》",
      snippet: "第一段。 人間革命的意思是 第三段。",
      refs: ["daisakuikeda/main/philos/buddhist/buddh-01.html"],
      url: "https://www.daisakuikeda.org/cht/main/philos/buddhist/buddh-01.html",
    },
  ]);
});

test("索引還在建：結果照回，但提醒查不到不代表沒有", async () => {
  const db = await indexedDb();
  db.raw.exec(`INSERT INTO sites (id, checked_at) VALUES ('daisakuikeda', 1);
    INSERT INTO pages (url, site, origin, priority, tier, due_at) VALUES ('x', 'daisakuikeda', 'sitemap', 1, 1, 0)`);
  const result = await search(noWeb, { query: "人間革命", sources: ["daisakuikeda"] }, db);
  assert.match(String(result.sources[0].index), /還有 1 頁沒抓/);
  assert.equal(result.results.length, 1);
});

test("排程還沒跑過（連資料表都沒有）：不算錯誤，說索引還沒建立", async () => {
  const result = await search(noWeb, { query: "人間革命", sources: ["sokaglobal"] }, sqliteDb());
  assert.deepEqual(result.results, []);
  assert.match(String(result.sources[0].index), /索引還沒建立/);
});

test("沒有索引資料庫（skill 版沒建索引）：不算錯誤，說沒有索引、查不到不代表沒有", async () => {
  const result = await search(noWeb, { query: "人間革命", sources: ["sokaglobal", "daisakuikeda"] });
  assert.deepEqual(result.results, []);
  assert.equal(result.sources.length, 2);
  for (const summary of result.sources) {
    assert.equal(summary.error, undefined);
    assert.equal(summary.has_more, false);
    assert.match(String(summary.index), /沒有建這個網站的索引.*查不到不代表網站上沒有/);
  }
});

const servePath = (path: string): FetchText => async () => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");

test("read 兩站的文章：每次現抓，前後篇轉成 ref，腳註放在最後一段", async () => {
  const page = await read(servePath("daisakuikeda/lecture.html"), { ref: "daisakuikeda/sub/resources/works/lect/sample.html" });
  assert.equal(page.source, "池田大作官方網站");
  assert.equal(page.category, "官方指導");
  assert.equal(page.url, "https://www.daisakuikeda.org/cht/sub/resources/works/lect/sample.html");
  assert.equal(page.title, "範例演講標題");
  assert.equal(page.date, "1999-03-07");
  assert.equal("prev" in page && page.prev, "daisakuikeda/sub/resources/works/lect/earlier.html");
  assert.ok("footnotes" in page && page.footnotes?.length);
});

test("read 網址也可以；每日箴言從 JSON 讀，但給人看的是箴言網頁", async () => {
  const byUrl = await read(servePath("sokaglobal/wisdom-chapter.html"), {
    ref: "https://www.sokaglobal.org/cht/resources/study-materials/buddhist-study/sample/chapter-1-1.html",
  });
  assert.equal(byUrl.ref, "sokaglobal/resources/study-materials/buddhist-study/sample/chapter-1-1.html");
  const daily = await read(servePath("daisakuikeda/daily.json"), { ref: "daisakuikeda/sub/quotations/daily/12-31" });
  assert.equal(daily.url, "https://www.daisakuikeda.org/cht/sub/quotations/index.html");
  assert.equal("body" in daily && daily.body, "第一則每日箴言。");
});

test("ref 只能是網站裡的路徑，不能跳出 /cht/", () => {
  assert.throws(() => parseRef("daisakuikeda/../admin/x.html"), /看不懂/);
  assert.throws(() => parseRef("https://www.sokaglobal.org/wp-json/x.json"), /看不懂/);
});
