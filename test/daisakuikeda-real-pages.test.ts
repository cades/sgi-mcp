// Runs only where the copyrighted sample pages exist locally (research/ is gitignored).
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { daisakuikeda as site } from "../src/sources/daisakuikeda.ts";

const dir = new URL("../research/fixtures/daisakuikeda/", import.meta.url);
const skip = !existsSync(dir) && "沒有本機真實樣本";
const real = (name: string) => readFileSync(new URL(name, dir), "utf8");
const BASE = "https://www.daisakuikeda.org/cht/";

/** "sub__resources__works__lect__index" → "sub/resources/works/lect/"; English copies and site chrome are not samples. */
function samplePaths(): Map<string, string> {
  const paths = new Map<string, string>();
  for (const name of readdirSync(dir)) {
    if (/^(en__|json__|robots|sitemap|cht_sitemap|home\.html|art\.html|search\.html)|\.js$/.test(name)) continue;
    const path = name
      .replace(/^cht__/, "")
      .replaceAll("__", "/")
      .replace(/(^|\/)index$/, "$1")
      .replace(/^terms\.html$/, "sub/terms.html");
    paths.set(path, name);
  }
  return paths;
}

const parse = (path: string) => site.parsePage(BASE + path, real(samplePaths().get(path)!));
const docOf = (path: string) => {
  const { docs } = parse(path);
  assert.equal(docs.length, 1, path);
  return docs[0];
};

const LISTINGS = [
  "sub/resources/works/essays/",
  "sub/resources/works/essays/bio-essays/",
  "sub/resources/works/essays/buddhist-essays/",
  "sub/resources/works/lect/",
  "sub/resources/works/props/",
  "sub/resources/commentary/commentaries-index.html",
  "sub/quotations/index.html",
  "sub/quotations/theme/",
  "sub/site-map.html",
];

test("真實樣本：內容頁都有標題和乾淨的內文，清單頁不產生文件", { skip }, () => {
  const paths = samplePaths();
  assert.ok(paths.size >= 42);
  for (const path of paths.keys()) {
    if (path.endsWith(".json")) continue;
    const { docs } = parse(path);
    if (LISTINGS.includes(path)) {
      assert.deepEqual(docs, [], path);
      continue;
    }
    assert.equal(docs.length, 1, path);
    const [doc] = docs;
    assert.equal(doc.refPath, path);
    assert.equal(doc.url, BASE + path);
    assert.ok(doc.title && !doc.title.includes("池田大作官方網站"), `${path} title`);
    assert.ok(doc.body.length >= 30, `${path} body`);
    assert.doesNotMatch(doc.body, /<\/?[a-z]|分享此頁內容|web share|SetFontSize|^來源[:：]/im, path);
    assert.ok(!doc.section?.includes("首頁"), path);
  }
});

test("真實樣本：日期與來源", { skip }, () => {
  const expectations: [string, string | null, string | null][] = [
    ["sub/resources/works/lect/ucla-century-of-humanity-1974.html", "1974-04-01", null],
    ["sub/tribute/remembrances/clark-strand-tribute.html", "2024-01-02", "2024年1月2日美國SGI《世界聖報》"],
    [
      "sub/events/archives/2018/feb/21-wang-ikeda-dialogue.html",
      "2018-02-21",
      "2017年4月19日、11月8日和2018年2月21日《聖教新聞》",
    ],
    ["sub/events/archives/2018/may/10-sino-japanese-friendship.html", "2018-05-10", "2018年5月11日《聖教新聞》"],
    ["sub/resources/works/props/proposal-for-the-normalization-of-sino-japan.html", "1968-09-08", null],
    ["sub/resources/works/essays/op-eds/jt-spec2003.html", "2003-09-11", null],
    ["main/educator/essays-on-education/ed-peking-univ.html", "2006-09-24", null],
    ["sub/resources/commentary/comment-jin-yong.html", "2007-12-22", "摘錄自2007年12月22日《聖教新聞》"],
    ["sub/resources/works/essays/bio-essays/encountering-josei-toda.html", null, "《池田大作全集第十八卷　隨筆》"],
    ["main/peacebuild/essays-on-peace/a-mirror.html", null, "編自《池田大作選集》"],
    ["main/culture/essays-on-culture/restoring-our-connections.html", null, "2006年10月《日本時報》"],
    ["main/philos/buddhist/buddh-01.html", null, null],
  ];
  for (const [path, date, source] of expectations) {
    const doc = docOf(path);
    assert.deepEqual([doc.date, doc.source], [date, source], path);
  }
  const lecture = docOf("sub/resources/works/lect/ucla-century-of-humanity-1974.html");
  assert.equal(lecture.title, "成為人道的世紀——對21世紀的建言");
  assert.equal(lecture.section, "資料庫 › 作品集 › 聲明｜致詞｜演講");
});

test("真實樣本：同一篇文章放在兩個網址，內文一字不差（去重用）", { skip }, () => {
  for (const [a, b] of [
    [
      "main/philos/essays-on-buddhism/buddh-living.html",
      "sub/resources/works/essays/buddhist-essays/buddh-living.html",
    ],
    ["main/peacebuild/friends/zhou-enlai.html", "sub/resources/works/essays/global-citizens/zhou-enlai.html"],
    [
      "main/profile/recollections/encountering-josei-toda.html",
      "sub/resources/works/essays/bio-essays/encountering-josei-toda.html",
    ],
  ]) {
    const [first, second] = [docOf(a), docOf(b)];
    assert.equal(first.body, second.body, a);
    assert.equal(first.source, second.source, a);
    assert.notEqual(first.section, second.section, a);
  }
});

test("真實樣本：圖說、影片說明、腳註不進內文；腳註與上下篇另外給", { skip }, () => {
  const buddh01 = site.articleFor("main/philos/buddhist/buddh-01.html", real("main__philos__buddhist__buddh-01.html"));
  assert.ok(buddh01);
  assert.doesNotMatch(buddh01.body, /韋拉克魯斯國際機場/);
  assert.match(buddh01.body, /^「一個人偉大的人性變革，將能轉換一國甚至全人類的宿命。」\[1\]——池田大作\n概要\n/);
  assert.deepEqual(buddh01.footnotes, ["[1] 池田大作（2003）。人間革命第一冊。台灣：正因文化。"]);
  assert.deepEqual([buddh01.prev, buddh01.next], [null, `${BASE}main/philos/buddhist/buddh-02.html`]);

  const buddh03 = site.articleFor("main/philos/buddhist/buddh-03.html", real("main__philos__buddhist__buddh-03.html"));
  assert.deepEqual(
    [buddh03?.prev, buddh03?.next],
    [`${BASE}main/philos/buddhist/buddh-02.html`, `${BASE}main/philos/buddhist/buddh-04.html`],
  );
  assert.equal(buddh03?.footnotes.length, 1);

  const culture = site.articleFor(
    "main/culture/cultivating-the-human-spirit/overview.html",
    real("main__culture__cultivating-the-human-spirit__overview.html"),
  );
  assert.equal(culture?.footnotes.length, 7);
  assert.match(culture?.footnotes[0] ?? "", /^\[1\] 池田大作（2006，10月12日）/);

  const zhou = docOf("main/peacebuild/friends/zhou-enlai.html");
  assert.match(zhou.body, /^我在關西接到周恩來總理逝世的消息。/);
});

test("真實樣本：各主題箴言索引交出 42 個主題頁；主題頁每則都有出處", { skip }, () => {
  const { links } = parse("sub/quotations/theme/");
  assert.equal(links.length, 42);
  assert.ok(
    links.every((url) => /^https:\/\/www\.daisakuikeda\.org\/cht\/sub\/quotations\/theme\/[\w-]+\.html$/.test(url)),
  );
  assert.ok(links.every((url) => site.crawlPlan(url)?.tier === 1));

  for (const [name, quotes] of [
    ["cht__sub__quotations__theme__human-revolution.html", 4],
    ["cht__sub__quotations__theme__peace.html", 14],
  ] as const) {
    const path = name.replace("cht__", "").replaceAll("__", "/");
    const [doc] = site.parsePage(BASE + path, real(name)).docs;
    const lines = doc.body.split("\n");
    assert.equal(lines.filter((line) => /^(摘自|譯自)[:：]/.test(line)).length, quotes, path);
    assert.equal(lines.length, quotes * 2, path);
    assert.equal(doc.section, "箴言 › 各主題箴言");
  }
});

test("真實樣本：每日箴言 JSON 366 則，每則都有出處，ref 不重複", { skip }, () => {
  const { docs } = site.parsePage(
    `${BASE}sub/quotations/daily/data-cht.json`,
    real("cht__sub__quotations__daily__data-cht.json"),
  );
  assert.equal(docs.length, 366);
  assert.equal(new Set(docs.map((doc) => doc.refPath)).size, 366);
  assert.ok(
    docs.every((doc) => doc.source && /^(摘自|譯自)：/.test(doc.source) && !/[<>]/.test(doc.source + doc.body)),
  );
  const leap = docs.find((doc) => doc.refPath === "sub/quotations/daily/02-29");
  assert.equal(leap?.title, "池田大作每日箴言（2月29日）");
});

test("真實樣本：年表（600 KB）與詞條彈出頁", { skip }, () => {
  const timeline = docOf("main/profile/timeline/");
  assert.equal(timeline.title, "年表");
  assert.ok(timeline.body.length > 9000);
  assert.doesNotMatch(timeline.body, /將手機螢幕/);
  assert.match(timeline.body, /1928年/);

  const glossary = docOf(
    "sub/resources/works/props/2021-peace-proposal-full/three-calamities-and-seven-disasters.html",
  );
  assert.equal(glossary.title, "三災七難");
  assert.match(glossary.body, /^佛教多部經典/);
});

test(
  "真實 sitemap：795 筆，67 筆不收（PDF、admin、網站地圖、每日箴言殼、podcast、條款等雜頁），活動新聞全是 tier 3",
  { skip },
  () => {
    const entries = site.parseSitemap(real("cht_sitemap.xml"));
    assert.equal(entries.length, 795);
    assert.ok(entries.every((entry) => entry.lastmod));
    const plans = entries.map((entry) => ({ url: entry.url, plan: site.crawlPlan(entry.url) }));
    assert.equal(plans.filter(({ plan }) => !plan).length, 67);
    const events = plans.filter(({ url }) => url.startsWith(`${BASE}sub/events/`));
    assert.equal(events.length, 372);
    assert.ok(events.every(({ plan }) => plan?.tier === 3));
    for (const { url } of plans) {
      const path = site.refPathFor(new URL(url));
      if (path) assert.equal(site.fetchUrlFor(path), url);
    }
  },
);
