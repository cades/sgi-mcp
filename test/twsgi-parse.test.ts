import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { parseTwsgiArticle, parseTwsgiSearch } from "../src/sources/twsgi.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/twsgi/${name}`, import.meta.url), "utf8");

test("搜尋列表：標題、文章編號、日期；網站地圖的連結不算", () => {
  const result = parseTwsgiSearch(fixture("search.html"));
  assert.deepEqual(result.hits, [
    { id: "10751", title: "第一則標題，有<引號>。", date: "2026-09-22" },
    { id: "9136", title: "第二則標題", date: "2022-09-02" },
  ]);
});

test("搜尋列表：目前頁是方括號裡的數字，有「下一頁」才算還有", () => {
  const middle = parseTwsgiSearch(fixture("search.html"));
  assert.deepEqual([middle.page, middle.hasMore], [2, true]);
  const only = parseTwsgiSearch(fixture("search-single-page.html"));
  assert.deepEqual([only.page, only.hasMore], [1, false]);
});

test("新聞內文：標題、日期、內文，&nbsp; 和 &mdash; 轉成正常文字", () => {
  const article = parseTwsgiArticle(fixture("news.html"));
  assert.ok(article);
  assert.equal(article.title, "新聞標題　副標");
  assert.equal(article.date, "2026-12-15");
  assert.match(article.body, /^第一段內文——破折號。\n　 第二段內文。/);
  assert.match(article.body, /照片說明/);
  assert.doesNotMatch(article.body, / /);
});

test("佛法教學內文用同一個解析器", () => {
  const article = parseTwsgiArticle(fixture("buddha.html"));
  assert.ok(article);
  assert.equal(article.title, "2019年11月 〈某御書〉");
  assert.equal(article.date, "2019-11-13");
  assert.match(article.body, /^學習班\n+《本文》\n+　本文第一句。\n　本文第二句。$/);
});

test("找不到的文章（標題和日期都空白）回 null", () => {
  assert.equal(parseTwsgiArticle(fixture("empty-article.html")), null);
});
