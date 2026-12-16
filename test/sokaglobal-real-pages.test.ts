// Runs only where the copyrighted sample pages exist locally (research/ is gitignored).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { SOKAGLOBAL_DAILY_FEED, sokaglobal } from "../src/sources/sokaglobal.ts";

const dir = new URL("../research/fixtures/sokaglobal/", import.meta.url);
const skip = !existsSync(dir) && "沒有本機真實樣本";
const real = (name: string) => readFileSync(new URL(name, dir), "utf8");

/** Sample files are named after their path with "/" as "_"; the canonical link gives the real path. */
function samplePages() {
  const names = existsSync(dir) ? readdirSync(new URL("pages/", dir)).map((name) => `pages/${name}`) : [];
  return [...names, "ch.html", "article.html"].map((name) => {
    const html = real(name);
    const canonical = html.match(/<link rel="canonical" href="\/cht\/([^"]+)"/)?.[1];
    assert.ok(canonical, name);
    return { name, refPath: canonical, url: `https://www.sokaglobal.org/cht/${canonical}`, html };
  });
}

const isDaily = (refPath: string) => refPath.startsWith("resources/daily-encouragement/");
const LIST_ONLY = new Set([
  "resources/study-materials/buddhist-study/the-wisdom-for-creating-happiness-and-peace.html",
  "resources/study-materials/buddhist-concepts.html",
]);
const WITHOUT_PAGER = new Set([
  "about-the-soka-gakkai/our-history.html",
  "resources/videos/how-to-chant.html",
  "resources/videos/treasure-the-connection-faces-of-the-soka-gakkai.html",
]);

test("真實內容頁：每頁一筆文件，標題、內文、日期、分類都有，側欄和分享鈕沒混進來", { skip }, () => {
  const pages = samplePages().filter(({ refPath }) => !isDaily(refPath) && !LIST_ONLY.has(refPath));
  assert.ok(pages.length >= 28);
  for (const { name, refPath, url, html } of pages) {
    const { docs } = sokaglobal.parsePage(url, html);
    assert.equal(docs.length, 1, name);
    const [doc] = docs;
    assert.equal(doc.refPath, refPath);
    assert.ok(doc.title && !doc.title.includes("\n"), name);
    assert.ok(doc.body.length > 150, name);
    assert.match(doc.date ?? "", /^\d{4}-\d{2}-\d{2}$/, name);
    assert.ok(doc.section && !doc.section.includes("首頁"), name);
    assert.doesNotMatch(doc.body, /各界之聲|一書彙集|<\w/, name);

    const article = sokaglobal.articleFor(refPath, html);
    assert.ok(article, name);
    if (!WITHOUT_PAGER.has(refPath)) assert.ok(article.prev || article.next, name);
  }
});

test("真實目錄頁只有連結清單，不進索引", { skip }, () => {
  for (const { refPath, url, html } of samplePages().filter(({ refPath }) => LIST_ONLY.has(refPath))) {
    assert.deepEqual(sokaglobal.parsePage(url, html).docs, [], refPath);
    assert.ok(sokaglobal.articleFor(refPath, html)?.title, refPath);
  }
});

test("真實頁的出處", { skip }, () => {
  const sourceOf = (refPath: string) => {
    const page = samplePages().find((sample) => sample.refPath === refPath);
    assert.ok(page, refPath);
    return sokaglobal.articleFor(refPath, page.html)?.source ?? null;
  };
  const wisdom = "resources/study-materials/buddhist-study/the-wisdom-for-creating-happiness-and-peace/";
  const nhr = "resources/study-materials/buddhist-study/the-new-human-revolution/";
  assert.match(sourceOf(`${wisdom}chapter-26-6.html`) ?? "", /^摘自.+（\d{4}年\d+月\d+日，.+）$/);
  assert.match(sourceOf(`${wisdom}chapter-2-7.html`) ?? "", /^摘自《法華經的智慧》/);
  assert.equal(sourceOf(`${wisdom}preface.html`), null);
  assert.equal(sourceOf(`${nhr}vol-30-chapter-4-61-70.html`), "《新人間革命》第三十卷〈曉鐘〉");
  assert.match(sourceOf(`${nhr}vol-30-chapter-5-51-60.html`) ?? "", /^《新人間革命》第三十卷〈[^〉]+〉$/);
  assert.match(sourceOf("in-society/news/buddhist-study-exams-held-2026.html") ?? "", /^\d{4}年.+《聖教新聞》$/);
  assert.match(sourceOf("practicing-buddhism/personal-experiences/weaving-a-path-to-the-future.html") ?? "", /^\d{4}年.+《聖教新聞》$/);
  assert.match(sourceOf("practicing-buddhism/personal-experiences/a-psycho-oncologist-on-cancer.html") ?? "", /SGI刊物/);
  assert.match(sourceOf("in-society/initiatives/21-day-health-challenge.html") ?? "", /^\d{4}年/);
});

test("真實頁的註解", { skip }, () => {
  for (const refPath of [
    "resources/study-materials/buddhist-study/the-basics-of-nichiren-buddhism-for-the-new-era-of-worldwide-kosen-rufu/chapter-3.html",
    "practicing-buddhism/personal-experiences/a-psycho-oncologist-on-cancer.html",
  ]) {
    const page = samplePages().find((sample) => sample.refPath === refPath);
    const article = page && sokaglobal.articleFor(refPath, page.html);
    assert.ok(article, refPath);
    assert.match(article.footnotes[0] ?? "", /^\*1 \S/, refPath);
    assert.match(article.body, /\*1/, refPath);
  }
});

test("真實每日箴言：網頁用 articleFor，JSON 366 則，同一天兩邊一致", { skip }, () => {
  const { docs } = sokaglobal.parsePage(SOKAGLOBAL_DAILY_FEED, real("j_resources_daily_encouragement.json"));
  assert.equal(docs.length, 366);
  assert.equal(new Set(docs.map((doc) => doc.refPath)).size, 366);
  for (const doc of docs) {
    assert.match(doc.refPath, /^resources\/daily-encouragement\/[a-z]+-\d+\.html$/);
    assert.match(doc.title, /^每日箴言（\d+月 ?\d+日）$/);
    assert.ok(doc.body && doc.source && !/[<>]/.test(doc.source), doc.refPath);
  }

  for (const { refPath, html } of samplePages().filter(({ refPath }) => isDaily(refPath))) {
    const article = sokaglobal.articleFor(refPath, html);
    assert.ok(article, refPath);
    assert.match(article.source ?? "", /^(摘自|譯自)《/);
    assert.match(article.prev ?? "", /\/cht\/resources\/daily-encouragement\/[a-z]+-\d+\.html$/);
    assert.match(article.next ?? "", /\/cht\/resources\/daily-encouragement\/[a-z]+-\d+\.html$/);
    const fromFeed = docs.find((doc) => doc.refPath === refPath);
    assert.deepEqual(
      [article.title, article.source, article.body],
      [fromFeed?.title, fromFeed?.source, fromFeed?.body],
      refPath,
    );
  }
});

test("真實網站地圖：1722 筆都有 lastmod；每日箴言網頁不爬，新聞排最後", { skip }, () => {
  const entries = sokaglobal.parseSitemap(real("cht_sitemap.xml"));
  assert.equal(entries.length, 1722);
  assert.ok(entries.every((entry) => /^\d{4}-\d{2}-\d{2}$/.test(entry.lastmod ?? "")));

  const plans = entries.map((entry) => ({ url: entry.url, plan: sokaglobal.crawlPlan(entry.url) }));
  const daily = plans.filter(({ url }) => url.includes("/cht/resources/daily-encouragement/"));
  assert.equal(daily.length, 366);
  assert.ok(daily.every(({ plan }) => plan === null));
  const news = plans.filter(({ url }) => url.includes("/cht/in-society/news/"));
  assert.ok(news.length >= 600 && news.every(({ plan }) => plan?.tier === 3));
  const latestOther = Math.max(...plans.filter(({ url, plan }) => plan && !url.includes("/in-society/news")).map(({ plan }) => plan?.priority ?? 0));
  assert.ok(news.every(({ plan }) => (plan?.priority ?? 0) > latestOther));
  const study = plans.filter(({ url }) => url.includes("/cht/resources/study-materials/"));
  assert.ok(study.length > 400 && study.every(({ plan }) => plan?.tier === 1));
});
