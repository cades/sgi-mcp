import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { SOKAGLOBAL_DAILY_FEED, sokaglobal } from "../src/sources/sokaglobal.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/sokaglobal/${name}`, import.meta.url), "utf8");
const SITE = "https://www.sokaglobal.org/cht/";
const WISDOM = "resources/study-materials/buddhist-study/the-wisdom-for-creating-happiness-and-peace/";
const NHR = "resources/study-materials/buddhist-study/the-new-human-revolution/";
const BASICS = "resources/study-materials/buddhist-study/the-basics-of-nichiren-buddhism-for-the-new-era-of-worldwide-kosen-rufu/";

test("《創造幸福與和平的智慧》：標題兩行用全形空白接起來，摘自行當出處，書的固定介紹句拿掉，上下篇看頁底", () => {
  const refPath = `${WISDOM}chapter-3-4.html`;
  assert.deepEqual(sokaglobal.articleFor(refPath, fixture("wisdom-chapter.html")), {
    title: "第一部　甲部名　第三章　乙章名（3-4）",
    section: "資料中心 › 佛法教材 › 《創造幸福與和平的智慧》",
    date: "2021-03-04",
    source: "摘自某次會議的指導（2000年1月2日，某地）",
    body: "3-4 節的標題\n這是本節的導言。\n第一段正文。\n第二段正文，「引號」照留。",
    footnotes: [],
    prev: `${SITE}${WISDOM}chapter-3-3.html`,
    next: `${SITE}${WISDOM}chapter-3-5.html`,
  });
});

test("parsePage 把內容頁變成一筆索引文件", () => {
  const refPath = `${WISDOM}chapter-3-4.html`;
  const { docs, links } = sokaglobal.parsePage(SITE + refPath, fixture("wisdom-chapter.html"));
  assert.deepEqual(links, []);
  assert.equal(docs.length, 1);
  assert.deepEqual(
    { refPath: docs[0].refPath, url: docs[0].url, title: docs[0].title, source: docs[0].source },
    { refPath, url: SITE + refPath, title: "第一部　甲部名　第三章　乙章名（3-4）", source: "摘自某次會議的指導（2000年1月2日，某地）" },
  );
});

test("新聞：內文的 class 有 share_btn_bottom 也照收，來源行去掉「來源：」，分享鈕、國家、圖片不進內文", () => {
  const article = sokaglobal.articleFor("in-society/news/fake-event.html", fixture("news.html"));
  assert.ok(article);
  assert.equal(article.title, "某地舉行活動");
  assert.equal(article.section, "扎根於社會 › 最新消息");
  assert.equal(article.date, "2026-01-05");
  assert.equal(article.body, "新聞第一段，提到日蓮與《某篇御書》。\n新聞第二段。");
  assert.equal(article.source, "2026年1月2日某刊物《某報》");
  assert.deepEqual([article.prev, article.next], [null, `${SITE}in-society/news/next-event.html`]);
});

test("人物故事：受訪者那行放在內文開頭，圖說拿掉，引言留著，最後的來源行當出處", () => {
  const article = sokaglobal.articleFor("practicing-buddhism/personal-experiences/fake-story.html", fixture("experience.html"));
  assert.ok(article);
  assert.equal(article.body, "某某人　某國\n開場的一段。\n引言的句子。\n引言旁的段落。\n第二個段落。\n最後一段。");
  assert.equal(article.source, "2022年1月1日某國SGI刊物《某刊》");
  assert.deepEqual(
    [article.prev, article.next],
    [`${SITE}practicing-buddhism/personal-experiences/previous-story.html`, null],
  );
});

test("《新人間革命》：出處從標題組出卷名和章名", () => {
  const article = sokaglobal.articleFor(`${NHR}vol-30-chapter-2-11-20.html`, fixture("nhr.html"));
  assert.ok(article);
  assert.equal(article.source, "《新人間革命》第三十卷〈某章名〉");
  assert.equal(article.section, "佛法教材 › 《新‧人間革命》");
  assert.equal(article.body, "某章名（11）\n第十一節的正文。\n「詩的一行\n詩的另一行」\n某章名（12）\n第十二節的正文。");
  assert.equal(article.next, `${SITE}${NHR}vol-30-chapter-2-21-30.html`);
});

test("教學基礎：註解另外列出，內文的註解記號寫成 *1", () => {
  const article = sokaglobal.articleFor(`${BASICS}chapter-2.html`, fixture("basics-chapter.html"));
  assert.ok(article);
  assert.deepEqual(article.footnotes, ["*1 第一個註解，含連結。", "*2 第二個註解。"]);
  assert.equal(article.body, "（一）第一節\n一、小節\n某個名詞*1的說明（御書1頁）。\n另一個名詞*2的說明。");
  assert.equal(article.source, null);
});

test("每日箴言網頁：用 articleFor 讀得到，上下則看 <link rel>", () => {
  assert.deepEqual(sokaglobal.articleFor("resources/daily-encouragement/march-3.html", fixture("daily.html")), {
    title: "每日箴言（3月 3日）",
    section: "每日箴言",
    date: null,
    source: "摘自《某書》第一卷〈某章〉",
    body: "今天的箴言第一句。\n今天的箴言第二句。",
    footnotes: [],
    prev: `${SITE}resources/daily-encouragement/march-2.html`,
    next: `${SITE}resources/daily-encouragement/march-4.html`,
  });
});

test("每日箴言 JSON：一則一筆，出處的 HTML 拿掉；網址不在站內或沒有內容的略過；和網頁讀出來的一致", () => {
  const { docs, links } = sokaglobal.parsePage(SOKAGLOBAL_DAILY_FEED, fixture("daily.json"));
  assert.deepEqual(links, []);
  assert.deepEqual(docs, [
    {
      refPath: "resources/daily-encouragement/march-3.html",
      url: `${SITE}resources/daily-encouragement/march-3.html`,
      title: "每日箴言（3月 3日）",
      section: "每日箴言",
      date: null,
      source: "摘自《某書》第一卷〈某章〉",
      body: "今天的箴言第一句。\n今天的箴言第二句。",
    },
    {
      refPath: "resources/daily-encouragement/february-29.html",
      url: `${SITE}resources/daily-encouragement/february-29.html`,
      title: "每日箴言（2月 29日）",
      section: "每日箴言",
      date: null,
      source: "摘自2000年度《某倡言》",
      body: "閏日的箴言。",
    },
  ]);

  const page = sokaglobal.articleFor(docs[0].refPath, fixture("daily.html"));
  assert.deepEqual(
    { title: page?.title, section: page?.section, date: page?.date, source: page?.source, body: page?.body },
    { title: docs[0].title, section: docs[0].section, date: docs[0].date, source: docs[0].source, body: docs[0].body },
  );
});

test("每日箴言 JSON 壞掉時丟錯，讓爬蟲重試，不要把索引裡的 366 則清掉", () => {
  assert.throws(() => sokaglobal.parsePage(SOKAGLOBAL_DAILY_FEED, "<html><title>Error Page</title></html>"));
  assert.throws(() => sokaglobal.parsePage(SOKAGLOBAL_DAILY_FEED, '{"data": []}'), /不是陣列/);
  assert.throws(() => sokaglobal.parsePage(SOKAGLOBAL_DAILY_FEED, "[]"), /沒有可用/);
});

test("只有連結清單的目錄頁不進索引，但 read 還是讀得到", () => {
  const html = fixture("book-index.html");
  const refPath = "resources/study-materials/buddhist-study/some-book.html";
  assert.deepEqual(sokaglobal.parsePage(SITE + refPath, html).docs, []);
  const article = sokaglobal.articleFor(refPath, html);
  assert.equal(article?.title, "《某本書》");
  assert.equal(article?.section, "佛法教材");
  assert.equal(article?.body, "一句介紹這本書的話。\n序文");
});

test("影片頁有字幕稿就進索引，連結清單和輪播不算內文", () => {
  const { docs } = sokaglobal.parsePage(`${SITE}resources/videos/some-video.html`, fixture("video.html"));
  assert.equal(docs.length, 1);
  assert.equal(docs[0].section, "資料中心 › 影片中心");
  assert.match(docs[0].body, /^影片的簡介。\n影片字幕稿：\n（旁白）：字幕稿的第1句/);
  assert.match(docs[0].body, /第12句，[^\n]+$/);
  assert.doesNotMatch(docs[0].body, /只是連結|影片中心|另一支影片/);
});

test("找不到內容區的頁面：articleFor 回 null，parsePage 沒有文件", () => {
  const html = "<html><head><title>x</title></head><body><p>沒有內容區</p></body></html>";
  assert.equal(sokaglobal.articleFor("resources/nothing.html", html), null);
  assert.deepEqual(sokaglobal.parsePage(`${SITE}resources/nothing.html`, html).docs, []);
});

test("crawlPlan：每日箴言網頁、站外、首頁、工具頁不爬", () => {
  for (const url of [
    `${SITE}resources/daily-encouragement/march-3.html`,
    "https://www.daisakuikeda.org/cht/resources/x.html",
    "https://www.sokaglobal.org/resources/study-materials/buddhist-concepts/compassion.html",
    SITE,
    `${SITE}search-result.html`,
    `${SITE}contact-us/general-inquiries/contact-form.html`,
    `${SITE}in-society/news/archive/2026/`,
    "not a url",
  ]) {
    assert.equal(sokaglobal.crawlPlan(url), null, url);
  }
});

test("crawlPlan：JSON 和教材先爬，新聞最後；教材是第 1 級，新聞第 3 級", () => {
  const paths = [
    "in-society/news/fake-event.html",
    "resources/global-issues-resources/peace-and-disarmament/promoting-tpnw.html",
    "in-society/peace-news/some-report.html",
    "in-society/initiatives/some-project.html",
    "contact-us/media-room/statements/some-statement.html",
    "resources/videos/how-to-chant.html",
    "practicing-buddhism/personal-experiences/fake-story.html",
    "about-the-soka-gakkai/our-history.html",
    "resources/study-materials/commemorative-dates/some-day.html",
    `${NHR}vol-30-chapter-2-11-20.html`,
    "resources/study-materials/buddhist-concepts/compassion.html",
    `${BASICS}chapter-2.html`,
    `${WISDOM}chapter-3-4.html`,
  ];
  const urls = [...paths.map((path) => SITE + path), SOKAGLOBAL_DAILY_FEED];
  const plans = new Map(urls.map((url) => [url, sokaglobal.crawlPlan(url)]));
  const sorted = [...urls].sort((a, b) => (plans.get(a)?.priority ?? 0) - (plans.get(b)?.priority ?? 0));
  assert.deepEqual(sorted, [...urls].reverse());
  assert.equal(plans.get(SOKAGLOBAL_DAILY_FEED)?.tier, 1);
  assert.equal(plans.get(`${SITE}${NHR}vol-30-chapter-2-11-20.html`)?.tier, 1);
  assert.equal(plans.get(`${SITE}practicing-buddhism/personal-experiences/fake-story.html`)?.tier, 2);
  assert.equal(plans.get(`${SITE}in-society/news/fake-event.html`)?.tier, 3);
  assert.equal(plans.get(`${SITE}in-society/peace-news/some-report.html`)?.tier, 3);
});

test("fetchUrlFor 和 refPathFor 互為反函數；危險路徑一律拒絕", () => {
  const refPath = `${WISDOM}chapter-3-4.html`;
  const url = sokaglobal.fetchUrlFor(refPath);
  assert.equal(url, SITE + refPath);
  assert.equal(sokaglobal.refPathFor(new URL(url ?? "")), refPath);
  assert.equal(sokaglobal.refPathFor(new URL(`${SITE}${refPath}?utm_source=x#top`)), refPath);

  for (const bad of ["../sitemap.xml", "resources/../../etc/passwd", "/cht/resources.html", "", "a b.html", "x.html?y=1", "https://evil.example/"]) {
    assert.equal(sokaglobal.fetchUrlFor(bad), null, bad);
  }
  assert.equal(sokaglobal.refPathFor(new URL("https://www.daisakuikeda.org/cht/x.html")), null);
  assert.equal(sokaglobal.refPathFor(new URL("https://www.sokaglobal.org/resources/x.html")), null);
  assert.equal(sokaglobal.refPathFor(new URL(SITE)), null);
});

test("網站地圖：每個 <url> 一筆，&amp; 還原，沒有 lastmod 的給 null", () => {
  assert.deepEqual(sokaglobal.parseSitemap(fixture("sitemap.xml")), [
    { url: SITE, lastmod: "2026-12-02" },
    { url: `${SITE}in-society/news/fake-event.html`, lastmod: "2026-11-19" },
    { url: `${SITE}resources/fake.html?a=1&b=2`, lastmod: null },
  ]);
});
