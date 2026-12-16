import { HTMLElement, inlineText, parse, textOf } from "../html.ts";
import type { Article, CrawlPlan, IndexedDoc, IndexedSite, ParsedPage, SitemapEntry, Tier } from "./indexed-site.ts";

const ORIGIN = "https://www.sokaglobal.org";
const SITE_ROOT = `${ORIGIN}/cht/`;
const HOSTS = new Set(["www.sokaglobal.org", "sokaglobal.org"]);
export const SOKAGLOBAL_DAILY_FEED = `${ORIGIN}/wp-json/resources/daily_encouragement/cht.json`;

const DAILY = "resources/daily-encouragement";
const DAILY_SECTION = "每日箴言";
const NHR = "resources/study-materials/buddhist-study/the-new-human-revolution";
const WISDOM_BLURB = /^《創造幸福與和平的智慧》一書彙集/;
const SOURCE_LINE = /^(?:摘自|譯自|來源\s*[：:]|出處\s*[：:])/;
/** Landing pages shorter than this, once link lists are gone, are only navigation and are not indexed. */
const MIN_LANDING_BODY = 200;

const NOT_INDEXED = new Set([
  "search-result.html",
  "tag-search-result.html",
  "site-map.html",
  "footer-banner.html",
  "sns-components.html",
  "top-component.html",
  "top-motion-images.html",
  "cookies-policy.html",
  "terms-of-use.html",
  "soka-gakkai-social-media-terms-of-use.html",
]);

/** Checked in order; a prefix covers its own index page ("x.html") and everything under "x/". */
const PLANS: [prefix: string, priority: number, tier: Tier][] = [
  ["resources/study-materials/buddhist-study/the-wisdom-for-creating-happiness-and-peace", 10, 1],
  ["resources/study-materials/buddhist-study/the-basics-of-nichiren-buddhism-for-the-new-era-of-worldwide-kosen-rufu", 11, 1],
  ["resources/study-materials/buddhist-concepts", 12, 1],
  [NHR, 13, 1],
  ["resources/study-materials/commemorative-dates", 14, 1],
  ["resources/study-materials", 15, 1],
  ["about-the-soka-gakkai", 20, 2],
  ["resources/constitution-of-the-soka-gakkai", 21, 2],
  ["resources/sg-charter", 21, 2],
  ["resources/sgi-charter", 21, 2],
  ["practicing-buddhism", 30, 2],
  ["resources/videos", 40, 2],
  ["contact-us/media-room", 50, 2],
  ["in-society/initiatives", 60, 2],
  ["in-society/initiatives-archive", 60, 2],
  ["in-society/peace-news", 70, 3],
  ["resources/global-issues-resources", 80, 2],
  ["in-society/news", 100, 3],
];
const OTHER_PAGES: CrawlPlan = { priority: 90, tier: 2 };

const isUnder = (path: string, prefix: string) => path === `${prefix}.html` || path.startsWith(`${prefix}/`);
const isSafeRefPath = (path: string) => /^[A-Za-z0-9_-][A-Za-z0-9._/-]*$/.test(path) && !path.includes("..");

function refPathFor(url: URL): string | null {
  if (!HOSTS.has(url.hostname) || !/^https?:$/.test(url.protocol) || !url.pathname.startsWith("/cht/")) return null;
  const path = url.pathname.slice("/cht/".length);
  return isSafeRefPath(path) ? path : null;
}

function refPathOf(url: string): string | null {
  try {
    return refPathFor(new URL(url));
  } catch {
    return null;
  }
}

const fetchUrlFor = (refPath: string) => (isSafeRefPath(refPath) ? SITE_ROOT + refPath : null);

function crawlPlan(url: string): CrawlPlan | null {
  if (url === SOKAGLOBAL_DAILY_FEED) return { priority: 0, tier: 1 };
  const path = refPathOf(url);
  if (!path?.endsWith(".html") || NOT_INDEXED.has(path)) return null;
  if (isUnder(path, DAILY) || isUnder(path, "contact-us/general-inquiries")) return null;
  const plan = PLANS.find(([prefix]) => isUnder(path, prefix));
  return plan ? { priority: plan[1], tier: plan[2] } : OTHER_PAGES;
}

const decodeXml = (text: string) =>
  text
    .replace(/&lt;/g, "<")
    .replace(/&gt;/g, ">")
    .replace(/&quot;/g, '"')
    .replace(/&apos;/g, "'")
    .replace(/&amp;/g, "&");

function parseSitemap(xml: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const [, block] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = block.match(/<loc>\s*([^<]*?)\s*<\/loc>/)?.[1];
    if (!loc) continue;
    const lastmod = block.match(/<lastmod>\s*([^<]*?)\s*<\/lastmod>/)?.[1];
    entries.push({ url: decodeXml(loc), lastmod: lastmod || null });
  }
  return entries;
}

const linesOf = (element: HTMLElement | null | undefined) =>
  textOf(element)
    .split("\n")
    .map((line) => line.trim())
    .filter(Boolean);

/** Like inlineText, full-width spaces stay: they are part of titles such as 《全集第六十一卷　對話》. */
const plainText = (html: string) =>
  /[<&]/.test(html) ? inlineText(parse(html)) : html.replace(/[ \t\r\n\u00a0]+/g, " ").trim();

/** 「摘自： 《書》」 becomes 「摘自《書》」; 「來源： 刊物」 loses its label. */
function cleanSource(line: string): string {
  return line
    .trim()
    .replace(/^(摘自|譯自)\s*[：:]\s*/, "$1")
    .replace(/^(?:來源|出處)\s*[：:]\s*/, "");
}

function absoluteUrl(href: string | undefined): string | null {
  if (!href) return null;
  try {
    const url = new URL(href, ORIGIN);
    return /^https?:$/.test(url.protocol) ? url.href : null;
  } catch {
    return null;
  }
}

/** The page's HTML from the element carrying `marker` up to the nearest end marker, so only that part is DOM-parsed. */
function cut(html: string, marker: string, endMarkers: string[]): string | null {
  const at = html.indexOf(marker);
  if (at < 0) return null;
  let end = html.length;
  for (const endMarker of endMarkers) {
    const found = html.indexOf(endMarker, at + marker.length);
    if (found >= 0 && found < end) end = html.lastIndexOf("<", found);
  }
  return html.slice(html.lastIndexOf("<", at), end);
}

const PAGE_END = ["<!-- Footer -->", "<footer"];

type Head = { date: string | null; title: string; prev: string | null; next: string | null };

function readHead(html: string): Head {
  const end = html.indexOf("</head>");
  const head = end < 0 ? "" : html.slice(0, end);
  const tag = (pattern: RegExp) => head.match(pattern)?.[0] ?? "";
  const attribute = (element: string, name: string) =>
    element.match(new RegExp(`\\s${name}=(["'])(.*?)\\1`))?.[2]?.replace(/&amp;|&#0?38;/g, "&");
  const relLink = (rel: string) =>
    absoluteUrl(attribute(tag(new RegExp(`<link\\b[^>]*\\srel=["']${rel}["'][^>]*>`)), "href"));
  const published = attribute(tag(/<meta\b[^>]*article:published_time[^>]*>/), "content");
  const title = head.match(/<title>([\s\S]*?)<\/title>/)?.[1] ?? "";
  return {
    date: published?.match(/^\d{4}-\d{2}-\d{2}/)?.[0] ?? null,
    title: plainText(title).replace(/\s*\|\s*創價學會全球網\s*$/, ""),
    prev: relLink("prev"),
    next: relLink("next"),
  };
}

/** Breadcrumbs without 首頁 and without the page's own entry (the last one, unlinked or equal to the title). */
function readSection(html: string, title: string): string | null {
  const crumbs = cut(html, 'class="area00"', ["</ul>"]);
  if (!crumbs) return null;
  const items = parse(crumbs).querySelectorAll("li");
  const last = items.at(-1);
  if (last && (!last.querySelector("a") || inlineText(last) === title)) items.pop();
  const trail = items.map(inlineText).filter((text) => text && text !== "首頁");
  return trail.length > 0 ? trail.join(" › ") : null;
}

const titleOf = (heading: HTMLElement | null) => linesOf(heading).join("　");

function removeAll(root: HTMLElement, selector: string) {
  for (const element of root.querySelectorAll(selector)) element.remove();
}

const NOT_CONTENT = ["cp-title01", "cp-date01", "js-share_btn", "share_btn_wrapper", "cp-btn01", "cp-pager01"];

type Page = { article: Article; isLanding: boolean };

function footnoteText(item: HTMLElement): string {
  return inlineText(item).replace(/^(\*\d+)\s*/, "$1 ");
}

/** Templates A–E: one `div.main-content` of lazyblock children, with title, pager and footnotes. */
function readMainContent(refPath: string, html: string, head: Head): Page | null {
  const slice = cut(html, 'class="main-content', ['class="side-content', ...PAGE_END]);
  const main = slice ? parse(slice).querySelector(".main-content") : null;
  if (!main) return null;

  removeAll(main, ".exp, picture, img, iframe, script, style, noscript");
  for (const marker of main.querySelectorAll('a[href^="#note-"]')) {
    marker.replaceWith(`*${marker.getAttribute("href")?.slice("#note-".length)}`);
  }
  const sources: string[] = [];
  for (const newsSource of main.querySelectorAll(".news-source")) {
    sources.push(inlineText(newsSource));
    newsSource.remove();
  }

  const title = titleOf(main.querySelector(".cp-title01 h1")) || head.title;
  const byline = inlineText(main.querySelector(".cp-title01 .name"));
  const lines: string[] = byline ? [byline] : [];
  const footnotes: string[] = [];
  for (const block of main.childNodes) {
    if (!(block instanceof HTMLElement) || NOT_CONTENT.some((name) => block.classList.contains(name))) continue;
    if (block.classList.contains("wp-block-lazyblock-notes")) {
      footnotes.push(...block.querySelectorAll("li").map(footnoteText).filter(Boolean));
      continue;
    }
    for (const line of linesOf(block)) {
      if (WISDOM_BLURB.test(line)) continue;
      if (SOURCE_LINE.test(line)) sources.push(line);
      else lines.push(line);
    }
  }

  const pager = main.querySelector(".cp-pager01")?.querySelectorAll("li") ?? [];
  const pagerUrl = (index: number) => absoluteUrl(pager[index]?.querySelector("a")?.getAttribute("href"));
  const source = sources.map(cleanSource).filter(Boolean).join("；") || (isUnder(refPath, NHR) ? nhrSource(title) : null);

  return {
    article: {
      title,
      section: readSection(html, title),
      date: head.date,
      source,
      body: lines.join("\n"),
      footnotes,
      prev: pagerUrl(0),
      next: pagerUrl(1),
    },
    isLanding: false,
  };
}

/** 「第三十卷：第四章〈曉鐘〉61─70節」 → 「《新人間革命》第三十卷〈曉鐘〉」. */
function nhrSource(title: string): string {
  const volume = title.match(/第[^卷：:\s]+卷/)?.[0] ?? "";
  const chapter = title.match(/〈[^〉]+〉/)?.[0] ?? "";
  return `《新人間革命》${volume}${chapter}`;
}

/** Template F: one quote per day in `div.area23 div.box01`; the series runs through <link rel=prev|next>. */
function readDailyPage(html: string, head: Head): Page | null {
  const slice = cut(html, 'class="area23', ['class="select01', ...PAGE_END]);
  const box = slice ? parse(slice).querySelector(".box01") : null;
  if (!box) return null;
  const day = inlineText(box.querySelector(".date"));
  const source = cleanSource(inlineText(box.querySelector(".name")));
  return {
    article: {
      title: day ? `${DAILY_SECTION}（${day}）` : DAILY_SECTION,
      section: DAILY_SECTION,
      date: null,
      source: source || null,
      body: linesOf(box.querySelectorAll(".text").at(-1)).join("\n"),
      footnotes: [],
      prev: head.prev,
      next: head.next,
    },
    isLanding: false,
  };
}

/** Template G: videos, book contents and section landing pages; link lists, carousels and cards are navigation. */
function readLandingPage(html: string, head: Head): Page | null {
  const slice =
    cut(html, 'class="content-block01', PAGE_END) ?? cut(html, 'class="area29', ['class="js-share_btn', ...PAGE_END]);
  const container = slice ? parse(slice).querySelector(".content-block01, .area29") : null;
  if (!container) return null;

  const heading = container.querySelector("h1");
  const title = titleOf(heading) || head.title;
  heading?.remove();
  removeAll(container, '.exp, picture, img, iframe, script, style, noscript, [class*="cp-o-"], .all-link');
  removeAll(container, ".js-share_btn, .share_btn_wrapper, .cp-btn01, .cp-pager01");
  for (const item of container.querySelectorAll("li")) {
    const link = item.querySelector("a");
    if (link && inlineText(link) === inlineText(item)) item.remove();
  }
  const body = linesOf(container).join("\n");
  return {
    article: {
      title,
      section: readSection(html, title),
      date: head.date,
      source: null,
      body,
      footnotes: [],
      prev: null,
      next: null,
    },
    isLanding: body.length < MIN_LANDING_BODY,
  };
}

function readPage(refPath: string, html: string): Page | null {
  const head = readHead(html);
  const page = isUnder(refPath, DAILY)
    ? readDailyPage(html, head)
    : (readMainContent(refPath, html, head) ?? readLandingPage(html, head));
  if (!page || (!page.article.title && !page.article.body)) return null;
  return page;
}

type DailyItem = { display_date?: unknown; text?: unknown; name?: unknown; url?: unknown };
const stringOf = (value: unknown) => (typeof value === "string" ? value : "");

/** Throws rather than returning nothing, so a broken feed keeps yesterday's 366 quotes in the index. */
function parseDailyFeed(json: string): IndexedDoc[] {
  const items: unknown = JSON.parse(json);
  if (!Array.isArray(items)) throw new Error("每日箴言 JSON 不是陣列");
  const docs: IndexedDoc[] = [];
  for (const item of items as DailyItem[]) {
    const href = stringOf(item.url);
    const refPath = href ? refPathOf(href.startsWith("/") ? ORIGIN + href : href) : null;
    const body = stringOf(item.text)
      .split(/\r?\n/)
      .map((line) => line.trim())
      .filter(Boolean)
      .join("\n");
    if (!refPath || !isUnder(refPath, DAILY) || !body) continue;
    const day = stringOf(item.display_date).trim();
    docs.push({
      refPath,
      url: SITE_ROOT + refPath,
      title: day ? `${DAILY_SECTION}（${day}）` : DAILY_SECTION,
      section: DAILY_SECTION,
      date: null,
      source: cleanSource(plainText(stringOf(item.name))) || null,
      body,
    });
  }
  if (docs.length === 0) throw new Error("每日箴言 JSON 裡沒有可用的箴言");
  return docs;
}

function parsePage(url: string, text: string): ParsedPage {
  if (url === SOKAGLOBAL_DAILY_FEED) return { docs: parseDailyFeed(text), links: [] };
  const refPath = refPathOf(url);
  const page = refPath ? readPage(refPath, text) : null;
  if (!refPath || !page || page.isLanding || !page.article.body) return { docs: [], links: [] };
  const { title, section, date, source, body } = page.article;
  return { docs: [{ refPath, url: SITE_ROOT + refPath, title, section, date, source, body }], links: [] };
}

export const sokaglobal: IndexedSite = {
  id: "sokaglobal",
  label: "創價學會全球網",
  sitemapUrl: `${SITE_ROOT}sitemap_lang.xml`,
  parserVersion: 1,
  extraUrls: [SOKAGLOBAL_DAILY_FEED],
  parseSitemap,
  crawlPlan,
  parsePage,
  fetchUrlFor,
  refPathFor,
  articleFor: (refPath, text) => readPage(refPath, text)?.article ?? null,
};
