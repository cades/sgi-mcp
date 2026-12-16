import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { test } from "node:test";
import { daisakuikeda as site } from "../src/sources/daisakuikeda.ts";

const fixture = (name: string) => readFileSync(new URL(`./fixtures/daisakuikeda/${name}`, import.meta.url), "utf8");
const BASE = "https://www.daisakuikeda.org/cht/";
const DAILY_JSON = `${BASE}sub/quotations/daily/data-cht.json`;

test("sitemap：每個 <url> 取出網址與 lastmod，&amp; 還原，沒有 lastmod 的給 null", () => {
  const xml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
	<url>
		<loc>https://www.daisakuikeda.org/cht/main/philos/buddhist/buddh-01.html</loc>
		<lastmod>2025-12-17T10:00:00+09:00</lastmod>
		<changefreq>weekly</changefreq>
	</url>
	<url><loc>https://www.daisakuikeda.org/cht/sub/page.html?a=1&amp;b=2</loc></url>
</urlset>`;
  assert.deepEqual(site.parseSitemap(xml), [
    { url: `${BASE}main/philos/buddhist/buddh-01.html`, lastmod: "2025-12-17T10:00:00+09:00" },
    { url: `${BASE}sub/page.html?a=1&b=2`, lastmod: null },
  ]);
});

test("額外網址：每日箴言 JSON 和各主題箴言索引頁", () => {
  assert.deepEqual(site.extraUrls, [DAILY_JSON, `${BASE}sub/quotations/theme/`]);
  assert.equal(site.sitemapUrl, `${BASE}google-sitemap.xml`);
});

test("crawlPlan：管理頁、PDF、網站地圖、每日箴言殼、podcast、站外網址都不收", () => {
  for (const url of [
    `${BASE}admin/ajaxsuccess.html`,
    `${BASE}assets/files/pp2009.pdf`,
    `${BASE}sub/site-map.html`,
    `${BASE}sub/quotations/index.html`,
    `${BASE}sub/audio-visual/podcasts/beautiful-earth/01-sample.html`,
    `${BASE}sub/audio-visual/podcasts/`,
    `${BASE}json/lang_switch.json`,
    `${BASE}main/philos/buddhist/buddh-01.html?utm_source=x`,
    "https://www.daisakuikeda.org/main/philos/buddhist/buddh-01.html",
    "https://www.daisakuikeda.org/chs/main/philos/buddhist/buddh-01.html",
    "https://www.sokaglobal.org/cht/main/philos/buddhist/buddh-01.html",
    "不是網址",
  ]) {
    assert.equal(site.crawlPlan(url), null, url);
  }
});

test("crawlPlan：箴言和佛教思想先爬，活動新聞最後；池田先生本人的文字是 tier 1", () => {
  const order = [
    DAILY_JSON,
    `${BASE}sub/quotations/theme/`,
    `${BASE}sub/quotations/theme/peace.html`,
    `${BASE}main/philos/buddhist/buddh-01.html`,
    `${BASE}sub/resources/works/essays/bio-essays/encountering-josei-toda.html`,
    `${BASE}sub/resources/commentary/comment-sample.html`,
    `${BASE}main/profile/bio/bio-01.html`,
    `${BASE}main/peacebuild/peace/peace-01.html`,
    `${BASE}main/educator/edu/edu-01.html`,
    `${BASE}main/culture/cultivating-the-human-spirit/overview.html`,
    `${BASE}sub/tribute/remembrances/sample.html`,
    `${BASE}sub/audio-visual/videos/sample.html`,
    `${BASE}sub/events/archives/2018/feb/21-sample.html`,
  ];
  const priorities = order.map((url) => site.crawlPlan(url)?.priority ?? Number.NaN);
  assert.deepEqual(
    priorities,
    [...priorities].sort((a, b) => a - b),
  );
  assert.ok(priorities[3] < priorities[4] && priorities[4] < priorities[5] && priorities.at(-2)! < priorities.at(-1)!);

  const tier = (path: string) => site.crawlPlan(BASE + path)?.tier;
  assert.equal(tier("sub/quotations/daily/data-cht.json"), 1);
  assert.equal(tier("sub/quotations/theme/peace.html"), 1);
  assert.equal(tier("main/philos/buddhist/buddh-01.html"), 1);
  assert.equal(tier("sub/resources/works/lect/sample.html"), 1);
  assert.equal(tier("sub/resources/interview/interview2/sample.html"), 1);
  assert.equal(tier("main/profile/recollections/sample.html"), 1);
  assert.equal(tier("main/peacebuild/friends/sample.html"), 1);
  assert.equal(tier("main/educator/essays-on-education/sample.html"), 1);
  assert.equal(tier("main/profile/bio/bio-01.html"), 2);
  assert.equal(tier("sub/resources/commentary/sample.html"), 2);
  assert.equal(tier("sub/resources/works/props/2021-peace-proposal-full/sample.html"), 2);
  assert.equal(tier("sub/tribute/remembrances/sample.html"), 2);
  assert.equal(tier("sub/audio-visual/videos/sample.html"), 3);
  assert.equal(tier("sub/events/archives/2018/feb/21-sample.html"), 3);
});

test("文章頁：標題不含 ttlinfo、日期取自 ttlinfo、來源行、麵包屑不含首頁與本頁標題", () => {
  const url = `${BASE}sub/resources/works/lect/sample.html`;
  const { docs, links } = site.parsePage(url, fixture("lecture.html"));
  assert.deepEqual(links, []);
  assert.equal(docs.length, 1);
  const [doc] = docs;
  assert.equal(doc.refPath, "sub/resources/works/lect/sample.html");
  assert.equal(doc.url, url);
  assert.equal(doc.title, "範例演講標題");
  assert.equal(doc.date, "1999-03-07");
  assert.equal(doc.source, "《範例全集第一卷》");
  assert.equal(doc.section, "資料庫 › 作品集");
  assert.equal(doc.body, "這是說明框的文字。\n第一段 內文，引用一句話。[1]\n小標題\n第二段內文\n換行後的句子。");
});

test("文章頁的 read：腳註、上一篇和下一篇換成絕對網址；不要 top 按鈕", () => {
  const article = site.articleFor("sub/resources/works/lect/sample.html", fixture("lecture.html"));
  assert.ok(article);
  assert.deepEqual(article.footnotes, ["[1] 某作者（2000）。某書。某出版社。"]);
  assert.equal(article.prev, `${BASE}sub/resources/works/lect/earlier.html`);
  assert.equal(article.next, `${BASE}sub/resources/works/lect/later.html`);
  assert.doesNotMatch(article.body, /圖說|影片說明|分享此頁|列印|來源|某作者|左欄|個人檔案/);
});

test("活動新聞：日期取自 datetitle，不取來源行裡的其他日期", () => {
  const [doc] = site.parsePage(`${BASE}sub/events/archives/2018/feb/21-sample.html`, fixture("event.html")).docs;
  assert.equal(doc.date, "2018-02-21");
  assert.equal(doc.title, "範例活動新聞");
  assert.equal(doc.section, "活動 › 2018年活動");
  assert.equal(doc.source, "2017年4月19日和2018年2月22日《某報》");
  assert.equal(doc.body, "某城市：活動新聞的第一段。\n活動新聞的第二段。");
  const article = site.articleFor("sub/events/archives/2018/feb/21-sample.html", fixture("event.html"));
  assert.deepEqual([article?.prev, article?.next], [`${BASE}sub/events/archives/2018/feb/24-other.html`, null]);
});

test("系列散文：沒有來源行時日期取自開頭的說明，說明留在內文", () => {
  const [doc] = site.parsePage(`${BASE}main/educator/essays-on-education/x.html`, fixture("essay-preamble.html")).docs;
  assert.equal(doc.date, "2006-09-24");
  assert.equal(doc.source, null);
  assert.equal(doc.section, "教育事業 › 文選");
  assert.match(doc.body, /^本文為「範例」系列散文之一/);
});

test("日期最後才看標題；沒有完整年月日就是 null", () => {
  const page = (title: string, paragraph: string) =>
    `<html><head><title>${title} | 池田大作官方網站</title></head><body><div id="container_main">` +
    `<p class="maintitle">${title}</p><p>${paragraph}</p></div><div id="footer"></div></body></html>`;
  const docOf = (html: string) => site.parsePage(`${BASE}sub/resources/works/essays/op-eds/x.html`, html).docs[0];
  assert.equal(docOf(page("2003年9月11日《某報》的投稿", "內文。")).date, "2003-09-11");
  const monthOnly = docOf(page("某篇散文", "內文。</p><p>來源： 2006年10月《某報》"));
  assert.deepEqual([monthOnly.date, monthOnly.source], [null, "2006年10月《某報》"]);
  const excerpt = docOf(page("某篇評論", "內文。</p><p>＜摘錄自2007年12月22日《某報》＞"));
  assert.deepEqual(
    [excerpt.date, excerpt.source, excerpt.body],
    ["2007-12-22", "摘錄自2007年12月22日《某報》", "內文。"],
  );
});

test("和平倡言的詞條彈出頁沒有網站外殼：標題取 <title>／h1，內文取 <p>", () => {
  const url = `${BASE}sub/resources/works/props/2021-peace-proposal-full/sample.html`;
  const [doc] = site.parsePage(url, fixture("glossary.html")).docs;
  assert.deepEqual(
    { title: doc.title, section: doc.section, date: doc.date, body: doc.body },
    { title: "範例詞條", section: null, date: null, body: "詞條的解釋文字。" },
  );
  const noTitle = fixture("glossary.html").replace(/<title>.*<\/title>/, "");
  assert.equal(
    site.articleFor("sub/resources/works/props/2021-peace-proposal-full/sample.html", noTitle)?.title,
    "範例詞條",
  );
});

test("各主題箴言索引：不產生文件，只交出主題頁的絕對網址（去重）", () => {
  const parsed = site.parsePage(`${BASE}sub/quotations/theme/`, fixture("theme-index.html"));
  assert.deepEqual(parsed, {
    docs: [],
    links: [
      `${BASE}sub/quotations/theme/topic-a.html`,
      `${BASE}sub/quotations/theme/topic-b.html`,
      `${BASE}sub/quotations/theme/topic-c.html`,
    ],
  });
  assert.equal(site.articleFor("sub/quotations/theme/", fixture("theme-index.html")), null);
});

test("主題箴言頁：一頁一筆文件，每則箴言後面跟著摘自／譯自", () => {
  const url = `${BASE}sub/quotations/theme/topic-a.html`;
  const [doc] = site.parsePage(url, fixture("theme.html")).docs;
  assert.equal(doc.title, "主題甲");
  assert.equal(doc.section, "箴言 › 各主題箴言");
  assert.equal(doc.body, "第一則箴言的內容。\n摘自： 《範例書甲》\n第二則箴言的內容。\n譯自： 《範例書乙》");
  const article = site.articleFor("sub/quotations/theme/topic-a.html", fixture("theme.html"));
  assert.deepEqual(
    [article?.prev, article?.next],
    [`${BASE}sub/quotations/theme/topic-z.html`, `${BASE}sub/quotations/theme/topic-b.html`],
  );
});

test("純連結清單頁和每日箴言的 JS 殼都不產生文件", () => {
  assert.deepEqual(site.parsePage(`${BASE}sub/resources/works/essays/sample/`, fixture("listing.html")), {
    docs: [],
    links: [],
  });
  assert.equal(site.articleFor("sub/resources/works/essays/sample/", fixture("listing.html")), null);
  const shell = `<html><body><div id="container_main"><p class="maintitle">池田大作每日箴言</p><blockquote>某句話</blockquote>
    <div class="daily-enc"><h4 id="date_str"></h4><div id="content"></div></div></div><div id="footer"></div></body></html>`;
  assert.deepEqual(site.parsePage(`${BASE}sub/quotations/index.html`, shell), { docs: [], links: [] });
});

test("每日箴言 JSON：一天一筆，ref 用補零的月日，來源去掉 HTML 標籤，<br> 變換行", () => {
  const { docs, links } = site.parsePage(DAILY_JSON, fixture("daily.json"));
  assert.deepEqual(links, []);
  assert.deepEqual(docs, [
    {
      refPath: "sub/quotations/daily/12-31",
      url: `${BASE}sub/quotations/index.html`,
      title: "池田大作每日箴言（12月31日）",
      section: "每日箴言",
      date: null,
      source: "摘自：《範例書甲》",
      body: "第一則每日箴言。",
    },
    {
      refPath: "sub/quotations/daily/12-08",
      url: `${BASE}sub/quotations/index.html`,
      title: "池田大作每日箴言（12月8日）",
      section: "每日箴言",
      date: null,
      source: "摘自：範例倡言",
      body: "第二則的第一段。\n第二則的第二段。",
    },
    {
      refPath: "sub/quotations/daily/09-05",
      url: `${BASE}sub/quotations/index.html`,
      title: "池田大作每日箴言（9月5日）",
      section: "每日箴言",
      date: null,
      source: "譯自：《範例書乙》",
      body: "第三則。",
    },
  ]);
});

test("每日箴言的 read：抓 JSON，挑出那一天；沒有那天就是 null", () => {
  const json = fixture("daily.json");
  assert.equal(site.fetchUrlFor("sub/quotations/daily/09-05"), DAILY_JSON);
  assert.equal(site.articleFor("sub/quotations/daily/09-05", json)?.body, "第三則。");
  assert.equal(site.articleFor("sub/quotations/daily/9-5", json)?.title, "池田大作每日箴言（9月5日）");
  assert.equal(site.articleFor("sub/quotations/daily/02-29", json), null);
  assert.equal(site.articleFor("sub/quotations/daily/12-31", "not json"), null);
  assert.equal(site.fetchUrlFor("sub/quotations/daily/13-01"), null);
});

test("fetchUrlFor／refPathFor 互為反函數；不安全的路徑一律拒絕", () => {
  for (const path of ["main/philos/buddhist/buddh-01.html", "main/profile/timeline/", "sub/quotations/theme/"]) {
    const url = site.fetchUrlFor(path);
    assert.equal(url, BASE + path);
    assert.equal(site.refPathFor(new URL(url!)), path);
  }
  assert.equal(
    site.refPathFor(new URL(`${BASE}main/philos/buddhist/buddh-01.html?x=1#sdendnote1sym`)),
    "main/philos/buddhist/buddh-01.html",
  );
  assert.equal(site.refPathFor(new URL("http://daisakuikeda.org/cht/sub/terms.html")), "sub/terms.html");
  for (const url of [
    "https://www.daisakuikeda.org/main/philos/buddhist/buddh-01.html",
    "https://www.sokaglobal.org/cht/sub/terms.html",
    `${BASE}assets/files/pp2009.pdf`,
    `${BASE}sub/quotations/daily/data-cht.json`,
    BASE,
  ]) {
    assert.equal(site.refPathFor(new URL(url)), null, url);
  }
  for (const path of [
    "../admin/x.html",
    "main/../admin/x.html",
    "main/./x.html",
    "/main/philos/buddhist/buddh-01.html",
    "main//x.html",
    "main/x.html?y=1",
    "assets/files/pp2009.pdf",
    "",
    "https://evil.example/x.html",
  ]) {
    assert.equal(site.fetchUrlFor(path), null, path);
  }
});

test("超大頁（例如年表）只把頭尾交給 DOM，中間用字串轉文字，結果一樣乾淨", () => {
  const rows = Array.from(
    { length: 4000 },
    (_, i) => `<tr><td><p>${1900 + (i % 100)}年</p></td><td><p>事件${i}&amp;說明</p></td></tr>`,
  ).join("\n");
  const html = `<html><head><title>範例年表 | 池田大作官方網站</title></head><body>
<div id="container_main">
  <div id="pathway"><a class="B_homeCrumb" href="/cht/">首頁</a> &raquo; <a class="B_crumb" href="/cht/main/profile/bio/bio-01.html">個人檔案</a></div>
  <div id="rightbox"><a href="javascript:SetFontSize('large')">放大</a></div>
  <p class="maintitle">範例年表</p>
  <div class="mobile_only alert"><p><strong>請把手機轉成橫向。</strong></p></div>
  <p><b>重要事件</b></p>
  <div id="imgleft"><img src="x.jpg"><p class="caption">年表圖說</p></div>
  <table style="width:100%">${rows}</table>
  <script>var hidden = "不該出現";</script>
  <p>來源： 《範例年表》</p>
  <div id="new_footer"><p><a name="_edn1" href="#_ednref1">1</a> 範例腳註。</p></div>
  <div id="bottomnavigation"><ul><li><a href="main/profile/bio/bio-02.html"><img alt="next" src="n.jpg"></a></li></ul></div>
</div>
<div id="footer"></div></body></html>`;
  assert.ok(html.length > 200_000);
  const article = site.articleFor("main/profile/timeline/", html);
  assert.ok(article);
  assert.equal(article.title, "範例年表");
  assert.equal(article.section, "個人檔案");
  assert.equal(article.source, "《範例年表》");
  assert.deepEqual(article.footnotes, ["[1] 範例腳註。"]);
  assert.equal(article.next, `${BASE}main/profile/bio/bio-02.html`);
  const lines = article.body.split("\n");
  assert.deepEqual(lines.slice(0, 3), ["重要事件", "1900年", "事件0&說明"]);
  assert.equal(lines.at(-1), "事件3999&說明");
  assert.doesNotMatch(article.body, /手機|年表圖說|不該出現|放大|範例腳註/);
});
