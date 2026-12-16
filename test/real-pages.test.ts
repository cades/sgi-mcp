// Runs only where the copyrighted sample pages exist locally (research/ is gitignored).
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { test } from "node:test";
import {
  parseDictionarySearch,
  parseGoshoPage,
  parseGoshoSearch,
  parseSutraPage,
  parseSutraSearch,
} from "../src/sources/sgilibrary.ts";
import { parseTwsgiArticle, parseTwsgiSearch } from "../src/sources/twsgi.ts";

const dir = new URL("../research/fixtures/sgilibrary/", import.meta.url);
const skip = !existsSync(dir) && "沒有本機真實樣本";
const real = (name: string) => readFileSync(new URL(name, dir), "utf8");

test("真實御書搜尋頁", { skip }, () => {
  const first = parseGoshoSearch(real("search-letter-p1.html"));
  assert.deepEqual([first.total, first.page, first.totalPages, first.hits.length], [170, 1, 17, 10]);
  assert.deepEqual(
    { title: first.hits[0].title, volume: first.hits[0].volume, page: first.hits[0].page },
    { title: "(004)伊豆配流事（致船守彌三郎夫婦書）", volume: "1", page: 36 },
  );
  assert.ok(first.hits.every((hit) => hit.snippet.includes("一念三千")));

  assert.equal(parseGoshoSearch(real("search-letter-p18-wraps-to-p1.html")).page, 1);
  const last = parseGoshoSearch(real("search-letter-p17-bessatsu.html"));
  assert.equal(last.page, 17);
  assert.ok(last.hits.some((hit) => hit.volume === "別冊"));
});

test("真實御書內文頁", { skip }, () => {
  const page = parseGoshoPage(real("letter_detail-v1-p36.html"));
  assert.ok(page);
  assert.equal(page.title, "伊豆配流事（致船守彌三郎夫婦書）");
  assert.equal(page.number, "004");
  assert.equal(page.date, "弘長元年6月");
  assert.deepEqual(page.letterRange, { first: 35, last: 37 });
  assert.ok(page.classical.length > 300 && page.vernacular.length > 300);
  assert.ok(!/[<>]/.test(page.classical + page.vernacular));

  const lastPage = parseGoshoPage(real("letter_detail-v1-p37-last.html"));
  assert.deepEqual(lastPage?.next, { volume: "1", page: 38 });
  assert.equal(parseGoshoPage(real("letter_detail-notfound.html")), null);
});

test("真實辭典頁", { skip }, () => {
  const result = parseDictionarySearch(real("search-dict-p1.html"));
  assert.deepEqual([result.total, result.page, result.totalPages, result.entries.length], [29, 1, 3, 10]);
  assert.equal(result.entries[0].term, "一念三千");
  assert.match(result.entries[0].text, /^\[yi2 nian4 san1 qian1\]/);
});

test("真實法華經頁", { skip }, () => {
  const few = parseSutraSearch(real("search-sutra.html"));
  assert.deepEqual(few.hits.map((hit) => hit.page), [116, 584]);
  const many = parseSutraSearch(real("search-sutra-many.html"));
  assert.deepEqual([many.totalPages, many.hits.length], [7, 10]);

  const page = parseSutraPage(real("sutra_detail-p116.html"));
  assert.equal(page?.chapter, "方便品");
  assert.deepEqual([page?.prev, page?.next], [115, 117]);
  assert.match(page?.original ?? "", /如是相、如是性/);
  assert.equal(parseSutraPage(real("sutra_detail-notfound.html")), null);
});

const twsgiDir = new URL("../research/fixtures/twsgi/", import.meta.url);
const realTwsgi = (name: string) => readFileSync(new URL(name, twsgiDir), "utf8");

test("真實 twsgi 頁", { skip: !existsSync(twsgiDir) && "沒有本機真實樣本" }, () => {
  const search = parseTwsgiSearch(realTwsgi("search-searchDate-師弟.html"));
  assert.equal(search.hits.length, 10);
  assert.deepEqual([search.hits[0].id, search.hits[0].date], ["10751", "2026-09-22"]);
  assert.ok(search.hits.every((hit) => hit.title.includes("師弟")));
  assert.deepEqual([search.page, search.hasMore], [1, false]);

  const first = parseTwsgiSearch(realTwsgi("news-list-l2_19-p1.html"));
  assert.deepEqual([first.page, first.hasMore], [1, true]);
  const pastEnd = parseTwsgiSearch(realTwsgi("news-list-l2_19-page9999-shows-last.html"));
  assert.ok(pastEnd.page > 100 && !pastEnd.hasMore);

  const article = parseTwsgiArticle(realTwsgi("news-detail.html"));
  assert.equal(article?.date, "2026-12-15");
  assert.match(article?.title ?? "", /國立政治大學宗教教育主題論壇/);
  assert.match(article?.body ?? "", /^國立政治大學「宗教週」/);
});
