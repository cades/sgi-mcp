import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import {
  parseDictionarySearch,
  parseGoshoPage,
  parseGoshoSearch,
  parseSutraPage,
  parseSutraSearch,
} from "../src/sources/sgilibrary.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/sgilibrary/${name}`, import.meta.url), "utf8");

test("御書搜尋：讀出總筆數、目前頁、總頁數", () => {
  const result = parseGoshoSearch(fixture("gosho-search.html"));
  assert.equal(result.total, 23);
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 3);
});

test("御書搜尋：每筆有篇名、冊、頁、摘要；別冊照樣認得", () => {
  const { hits } = parseGoshoSearch(fixture("gosho-search.html"));
  assert.deepEqual(
    hits.map(({ title, volume, page }) => ({ title, volume, page })),
    [
      { title: "(004)甲篇（致某人書）", volume: "1", page: 36 },
      { title: "(004)甲篇（致某人書）", volume: "1", page: 37 },
      { title: "乙篇　下", volume: "別冊", page: 228 },
    ],
  );
  assert.match(hits[0].snippet, /測試詞之後文字/);
  assert.equal(hits[2].snippet, "別冊裡的<經名>與測試詞。");
});

test("搜尋結果 0 筆時，頁數是 1 之 1、沒有結果", () => {
  const result = parseGoshoSearch(fixture("gosho-search-empty.html"));
  assert.deepEqual(result, { total: 0, page: 1, totalPages: 1, hits: [] });
});

test("御書內文：篇名、編號、年月、聖壽、文言與白話分開", () => {
  const page = parseGoshoPage(fixture("gosho-page.html"));
  assert.ok(page);
  assert.equal(page.volume, "1");
  assert.equal(page.page, 36);
  assert.equal(page.number, "004");
  assert.equal(page.title, "甲篇（致某人書）");
  assert.equal(page.date, "弘長元年6月");
  assert.equal(page.age, "40歲");
  assert.equal(page.recipient, null);
  assert.equal(page.classical, "文言第一段。\n　　文言第二段，有<經名>。");
  assert.equal(page.vernacular, "白話第一段。\n　　白話第二段。");
});

test("御書內文：翻頁按鈕寫在 onclick 裡，也讀得出本篇頁碼範圍", () => {
  const page = parseGoshoPage(fixture("gosho-page.html"));
  assert.ok(page);
  assert.deepEqual(page.letterRange, { first: 35, last: 37 });
  assert.deepEqual(page.prev, { volume: "1", page: 35 });
  assert.deepEqual(page.next, { volume: "1", page: 37 });
});

test("內文頁寫「目前暫無資料」時回 null", () => {
  assert.equal(parseGoshoPage(fixture("not-found.html")), null);
  assert.equal(parseSutraPage(fixture("not-found.html")), null);
});

test("辭典：讀出每個條目的詞和完整內文，保留頁數", () => {
  const result = parseDictionarySearch(fixture("dictionary-search.html"));
  assert.equal(result.total, 12);
  assert.equal(result.page, 2);
  assert.equal(result.totalPages, 2);
  assert.deepEqual(result.entries, [
    { term: "某詞‧延伸", text: "[mou3 ci2]　延伸條目，見<某經>。某詞之例。" },
    { term: "某詞", text: "[mou3 ci2]　本條目第一句。\n第二句。" },
  ]);
});

test("法華經搜尋：沒有翻頁欄時當作只有一頁；「-」當作沒有", () => {
  const result = parseSutraSearch(fixture("sutra-search.html"));
  assert.equal(result.total, 2);
  assert.equal(result.page, 1);
  assert.equal(result.totalPages, 1);
  assert.deepEqual(result.hits, [
    { sutra: "妙法蓮華經", page: 116, scroll: "1", chapter: "方便品", chapterNo: "2" },
    { sutra: "觀普賢菩薩行法經", page: 700, scroll: null, chapter: "佛說觀普賢菩薩行法經", chapterNo: null },
  ]);
});

test("法華經內文：原文、語體文、經名卷品、前後頁", () => {
  const page = parseSutraPage(fixture("sutra-page.html"));
  assert.deepEqual(page, {
    page: 116,
    sutra: "妙法蓮華經",
    scroll: "1",
    chapter: "方便品",
    chapterNo: "2",
    original: "原文第一句。\n原文第二句。",
    vernacular: "語體文第一句。\n語體文第二句。",
    prev: 115,
    next: 117,
  });
});
