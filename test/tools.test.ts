import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import type { FetchText } from "../src/http.ts";
import { parseRef } from "../src/refs.ts";
import { define, read, search, snippetAround, splitParts } from "../src/tools.ts";

const field = (value: object | undefined, key: string) => (value as Record<string, unknown> | undefined)?.[key];

const fixture = (path: string) => readFileSync(new URL(`./fixtures/${path}`, import.meta.url), "utf8");

/** Serves the first fixture whose URL fragment matches; records every URL asked for. */
function fakeSite(routes: [string, string][]) {
  const requested: string[] = [];
  const fetchText: FetchText = async (url) => {
    requested.push(url);
    const route = routes.find(([fragment]) => url.includes(fragment));
    if (!route) throw new Error(`沒有假頁面：${url}`);
    return fixture(route[1]);
  };
  return { fetchText, requested };
}

test("御書搜尋：篇名、文言、白話三種一起查，同一篇合併成一筆", async () => {
  const site = fakeSite([
    ["chose_Chinese=name", "sgilibrary/gosho-search-empty.html"],
    ["chose_Chinese=classical", "sgilibrary/gosho-search.html"],
    ["chose_Chinese=vernacular", "sgilibrary/gosho-search.html"],
  ]);
  const result = await search(site.fetchText, { query: "測試詞", sources: ["gosho"] });

  assert.equal(site.requested.length, 3);
  assert.deepEqual(result.sources, [{ source: "御書", totals: { 篇名: 0, 文言文: 23, 白話文: 23 }, has_more: true }]);
  assert.equal(result.results.length, 2);
  assert.deepEqual(result.results[0], {
    source: "御書",
    category: "原典",
    title: "甲篇（致某人書）",
    number: "004",
    location: "第 1 冊，第 36、37 頁",
    matched_in: ["文言文", "白話文"],
    snippet: "前文一二三四五六七八九十。測試詞之後文字。◇◆◇",
    refs: ["gosho/1/36", "gosho/1/37"],
    url: "https://cht.sgilibrary.org/letter_detail/36?volumes=1",
  });
  assert.equal(field(result.results[1], "url"), "https://cht.sgilibrary.org/letter_detail/228?volumes=%E5%88%A5%E5%86%8A");
});

test("要的頁數超過最後一頁時，網站偷偷回第 1 頁，這裡要當成沒有結果", async () => {
  const site = fakeSite([["/letter/", "sgilibrary/gosho-search.html"]]);
  const result = await search(site.fetchText, { query: "測試詞", sources: ["gosho"], page: 5 });
  assert.deepEqual(result.results, []);
  assert.equal(field(result.sources[0], "has_more"), false);
});

test("一個來源壞掉時，其他來源照樣回結果，壞的那個標出錯誤", async () => {
  const site = fakeSite([
    ["/sutra/", "sgilibrary/sutra-search.html"],
    ["/index-news.php", "twsgi/search-single-page.html"],
  ]);
  const result = await search(site.fetchText, { query: "測試詞" });
  assert.match(String(field(result.sources.find((s) => s.source === "gosho"), "error")), /沒有假頁面/);
  assert.deepEqual(
    result.results.map((r) => field(r, "refs")),
    [["sutra/116"], ["sutra/700"], ["twsgi/news/42"]],
  );
  assert.deepEqual(
    result.results.map((r) => field(r, "title")).slice(0, 2),
    ["妙法蓮華經 方便品", "佛說觀普賢菩薩行法經"],
  );
});

test("twsgi 搜尋：超過最後一頁會顯示最後一頁，這裡當成沒有結果", async () => {
  const site = fakeSite([["/index-news.php", "twsgi/search.html"]]);
  const onPage = await search(site.fetchText, { query: "測", sources: ["twsgi"], page: 2 });
  assert.equal(onPage.results.length, 2);
  assert.equal(field(onPage.sources[0], "has_more"), true);
  const past = await search(site.fetchText, { query: "測", sources: ["twsgi"], page: 9 });
  assert.deepEqual([past.results.length, field(past.sources[0], "has_more")], [0, false]);
});

test("讀御書：回文言、白話、篇頁範圍；在篇中間時 next 指向本篇下一頁", async () => {
  const site = fakeSite([["/letter_detail/36?volumes=1", "sgilibrary/gosho-page.html"]]);
  const page = await read(site.fetchText, { ref: "gosho/1/36" });
  assert.equal(field(page, "title"), "甲篇（致某人書）");
  assert.equal(field(page, "location"), "第 1 冊，第 36 頁（本篇第 35–37 頁）");
  assert.equal(field(page, "prev"), "gosho/1/35");
  assert.equal(field(page, "next"), "gosho/1/37");
  assert.equal(field(page, "next_letter_first_page"), null);
});

test("讀御書：用原網址也可以", async () => {
  const site = fakeSite([["/letter_detail/36?volumes=1", "sgilibrary/gosho-page.html"]]);
  const page = await read(site.fetchText, { ref: "https://cht.sgilibrary.org/letter_detail/36?pageNum=10&volumes=1" });
  assert.equal(page.ref, "gosho/1/36");
});

test("讀不存在的頁面時報錯，不回空白內容", async () => {
  const site = fakeSite([["/letter_detail/", "sgilibrary/not-found.html"]]);
  await assert.rejects(read(site.fetchText, { ref: "gosho/1/2000" }), /御書沒有這一頁/);
});

test("讀 twsgi 長文章時分段", async () => {
  const site = fakeSite([["n_id=7", "twsgi/news.html"]]);
  const article = await read(site.fetchText, { ref: "twsgi/news/7" });
  assert.deepEqual([field(article, "part"), field(article, "parts")], [1, 1]);
  await assert.rejects(read(site.fetchText, { ref: "twsgi/news/7", part: 2 }), /只有 1 段/);
});

test("ref 只接受白名單網站和固定格式", () => {
  assert.deepEqual(parseRef("gosho/別冊/228"), { kind: "gosho", volume: "別冊", page: 228 });
  assert.deepEqual(parseRef("https://www.twsgi.org.tw/buddha-detail.php?b_id=1428"), { kind: "twsgi-buddha", id: "1428" });
  for (const bad of ["https://evil.example/letter_detail/1?volumes=1", "http://cht.sgilibrary.org/sutra_detail/1", "gosho/0/1", "gosho/1/abc", "sutra/785", "twsgi/news/1;drop", "../etc"]) {
    assert.throws(() => parseRef(bad), /看不懂|只接受/, bad);
  }
});

test("辭典：完全相符的條目放 entry，其他相關詞只給開頭", async () => {
  const site = fakeSite([["/dictionary/", "sgilibrary/dictionary-search.html"]]);
  const result = await define(site.fetchText, { term: "某詞", page: 2 });
  assert.deepEqual(result.entry, { term: "某詞", text: "[mou3 ci2]　本條目第一句。\n第二句。" });
  assert.deepEqual(result.related, [{ term: "某詞‧延伸", preview: "[mou3 ci2]　延伸條目，見<某經>。某詞之例。" }]);
  assert.equal(result.has_more, false);
});

test("摘要從關鍵字前面一點開始切，前後有刪節就加 …", () => {
  const text = `${"甲".repeat(100)}關鍵${"乙".repeat(300)}`;
  const snippet = snippetAround(text, "關鍵", 50);
  assert.ok(snippet.startsWith("…甲") && snippet.endsWith("…"));
  assert.ok(snippet.includes("關鍵"));
  assert.equal(snippetAround("短文", "沒有"), "短文");
});

test("分段：照換行切，每段不超過上限，單行太長也會切開", () => {
  const parts = splitParts(["一".repeat(4), "二".repeat(4), "三".repeat(12)].join("\n"), 10);
  assert.deepEqual(parts, ["一一一一\n二二二二", "三三三三三三三三三三", "三三"]);
  assert.ok(parts.every((part) => part.length <= 10));
  assert.deepEqual(splitParts(""), [""]);
});
