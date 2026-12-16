import { type HTMLElement, inlineText, parse, textOf } from "../html.ts";
import type { Article, CrawlPlan, IndexedDoc, IndexedSite, ParsedPage, SitemapEntry, Tier } from "./indexed-site.ts";

/** Every href on the site is relative to <base href="/cht/">. */
const BASE = "https://www.daisakuikeda.org/cht/";
const HOSTS = new Set(["www.daisakuikeda.org", "daisakuikeda.org"]);
const DAILY_JSON_PATH = "sub/quotations/daily/data-cht.json";
const DAILY_PAGE_URL = `${BASE}sub/quotations/index.html`;
const THEME_INDEX_PATH = "sub/quotations/theme/";

/** Dot-separated word segments joined by "/", so "..", "//" and a leading "/" cannot occur. */
const SAFE_PATH = /^[\w-]+(?:\.[\w-]+)*(?:\/[\w-]+(?:\.[\w-]+)*)*\/?$/;
const DAILY_REF = /^sub\/quotations\/daily\/(\d{1,2})-(\d{1,2})$/;
const DATE = /(\d{4})\s*年\s*(\d{1,2})\s*月\s*(\d{1,2})\s*日/;
const SOURCE_LINE = /^(?:(?:來源|出處)\s*[:：]\s*(.+)|[＜<]\s*((?:摘錄自|摘自|譯自).+?)\s*[＞>])$/;

const NOT_INDEXED = [
  /^admin\//,
  /^assets\//,
  /^search-results/,
  /^sub\/site-map\.html$/,
  /^sub\/quotations\/index\.html$/,
  /^sub\/audio-visual\/podcasts\//,
  /^sub\/(home|links|faq|contact-us|terms|cookies-policy)\.html$/,
];

const PRIORITIES: [RegExp, number][] = [
  [/^sub\/quotations\//, 5],
  [/^main\/philos\//, 10],
  [/^sub\/resources\/works\//, 12],
  [/^sub\/resources\//, 20],
  [/^main\/profile\//, 22],
  [/^main\/peacebuild\//, 30],
  [/^main\/educator\//, 32],
  [/^main\/culture\//, 34],
  [/^sub\/audio-visual\//, 60],
  [/^sub\/events\//, 100],
];
const OTHER_PRIORITY = 50;

const PEACE_PROPOSAL_GLOSSARY = /^sub\/resources\/works\/props\/\d{4}-peace-proposal-full\/[^/]+\.html$/;
const IKEDAS_OWN_WORDS = [
  /^sub\/quotations\//,
  /^main\/philos\//,
  /^sub\/resources\/(?:works|interview)\//,
  /^main\/[^/]+\/(?:essays-on-[^/]+|recollections|friends|education-proposal)\//,
];

function tierOf(path: string): Tier {
  if (/^sub\/(?:events|audio-visual)\//.test(path)) return 3;
  if (PEACE_PROPOSAL_GLOSSARY.test(path)) return 2;
  return IKEDAS_OWN_WORDS.some((pattern) => pattern.test(path)) ? 1 : 2;
}

const isPagePath = (path: string) => path.endsWith(".html") || path.endsWith("/");

/** The part after /cht/, or null for other sites and unsafe paths. Query and hash are ignored. */
function sitePath(url: URL): string | null {
  if (!/^https?:$/.test(url.protocol) || !HOSTS.has(url.hostname) || !url.pathname.startsWith("/cht/")) return null;
  const path = url.pathname.slice("/cht/".length);
  return SAFE_PATH.test(path) ? path : null;
}

function toUrl(href: string, base?: string): URL | null {
  try {
    return new URL(href, base);
  } catch {
    return null;
  }
}

function parseSitemap(xml: string): SitemapEntry[] {
  const entries: SitemapEntry[] = [];
  for (const [, block] of xml.matchAll(/<url>([\s\S]*?)<\/url>/g)) {
    const loc = block.match(/<loc>\s*([^<]*?)\s*<\/loc>/)?.[1];
    if (!loc) continue;
    const lastmod = block.match(/<lastmod>\s*([^<]*?)\s*<\/lastmod>/)?.[1] || null;
    entries.push({ url: loc.replaceAll("&amp;", "&"), lastmod });
  }
  return entries;
}

function crawlPlan(url: string): CrawlPlan | null {
  const parsed = toUrl(url);
  if (!parsed || parsed.search || parsed.hash) return null;
  const path = sitePath(parsed);
  if (path === DAILY_JSON_PATH) return { priority: 0, tier: 1 };
  if (!path || !isPagePath(path) || NOT_INDEXED.some((pattern) => pattern.test(path))) return null;
  const priority = PRIORITIES.find(([pattern]) => pattern.test(path))?.[1] ?? OTHER_PRIORITY;
  return { priority, tier: tierOf(path) };
}

/** Text of an HTML fragment without a DOM: tags become line breaks or nothing, entities are decoded. */
function fragmentText(html: string): string {
  const plain = html
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1\s*>/gi, "")
    .replace(/<!--[\s\S]*?-->/g, "")
    .replace(/<br\s*\/?>|<\/?(?:p|div|li|ul|ol|tr|table|blockquote|h[1-6])\b[^>]*>/gi, "\n")
    .replace(/<[^>]*>/g, "");
  return plain.includes("&") ? parse(plain.replace(/</g, "&lt;")).text : plain;
}

/** One paragraph per line, with whitespace (full-width spaces included) trimmed. */
const paragraphs = (text: string) =>
  text
    .replace(/[ \t\r\u00a0]+/g, " ")
    .trim()
    .split(/\s*\n\s*/)
    .filter(Boolean);

const isMonthDay = (month: number, day: number) => month >= 1 && month <= 12 && day >= 1 && day <= 31;
const pad = (n: number) => String(n).padStart(2, "0");

function isoDate(text: string | null | undefined): string | null {
  const match = text?.match(DATE);
  if (!match) return null;
  const [year, month, day] = match.slice(1).map(Number);
  return isMonthDay(month, day) ? `${year}-${pad(month)}-${pad(day)}` : null;
}

function dailyRef(refPath: string): { month: number; day: number } | null {
  const match = refPath.match(DAILY_REF);
  if (!match) return null;
  const [month, day] = match.slice(1).map(Number);
  return isMonthDay(month, day) ? { month, day } : null;
}

type DailyQuote = { month: number; day: number; body: string; source: string | null };

/** sub/quotations/index.html is a JS shell that loads this feed: [{ "date": "12-31", "content": "…", "source": "…" }]. */
function dailyQuotes(json: string): DailyQuote[] {
  let data: unknown;
  try {
    data = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(data)) return [];
  return data.flatMap((entry) => {
    const date = typeof entry?.date === "string" ? entry.date.match(/^(\d{1,2})-(\d{1,2})$/) : null;
    if (!date || typeof entry.content !== "string") return [];
    const body = paragraphs(fragmentText(entry.content)).join("\n");
    if (!body) return [];
    const source = typeof entry.source === "string" ? paragraphs(fragmentText(entry.source)).join(" ") : "";
    return [{ month: Number(date[1]), day: Number(date[2]), body, source: source.replace(/：\s+/g, "：") || null }];
  });
}

function dailyArticle(quote: DailyQuote): Article {
  return {
    title: `池田大作每日箴言（${quote.month}月${quote.day}日）`,
    section: "每日箴言",
    date: null,
    source: quote.source,
    body: quote.body,
    footnotes: [],
    prev: null,
    next: null,
    url: DAILY_PAGE_URL,
  };
}

function dailyDoc(quote: DailyQuote): IndexedDoc {
  const { title, section, date, source, body } = dailyArticle(quote);
  return {
    refPath: `sub/quotations/daily/${pad(quote.month)}-${pad(quote.day)}`,
    url: DAILY_PAGE_URL,
    title,
    section,
    date,
    source,
    body,
  };
}

/** Beyond this the DOM parse alone would blow a free Worker's CPU budget (the 500 KB timeline table). */
const MAX_DOM_CHARS = 100_000;

const NOISE = [
  "#pathway",
  "#rightbox",
  "#beyondwords-player",
  "#bottomnavigation",
  "#new_footer",
  ".sns-share",
  ".mobile_only",
  ".caption",
  "p.datetitle",
  "script",
  "style",
  "noscript",
  "iframe",
  "audio",
  "video",
].join(", ");

const LISTING = ".resourceslist, h3.essayctg, .themelist, .newsblock";

function documentTitle(html: string): string {
  const start = html.indexOf("<title>");
  const end = start < 0 ? -1 : html.indexOf("</title>", start);
  if (end < 0) return "";
  return parse(html.slice(start + "<title>".length, end))
    .text.replace(/\s*\|\s*池田大作官方網站\s*$/, "")
    .trim();
}

const TAIL_MARKERS = ['<div id="new_footer"', '<div id="bottomnavigation"', '<div class="sns-share"'];

/**
 * The content column, from #container_main to the site footer. Past MAX_DOM_CHARS only the head (breadcrumbs, title)
 * and the tail (footnotes, navigation) go to the DOM; the text in between comes back as plain text.
 * The footer and tail markers sit near the end, so lastIndexOf finds them without scanning the whole page.
 */
function contentColumn(html: string): { root: HTMLElement; extraText: string } | null {
  const start = html.indexOf('<div id="container_main"');
  if (start < 0) return null;
  const end = html.lastIndexOf('<div id="footer"');
  const column = html.slice(start, end > start ? end : undefined);
  if (column.length <= MAX_DOM_CHARS) return { root: parse(column), extraText: "" };

  const titleEnd = column.indexOf("</p>", column.indexOf('class="maintitle"'));
  const headEnd = titleEnd < 0 ? 0 : titleEnd + "</p>".length;
  const tailStart = Math.min(
    ...TAIL_MARKERS.map((marker) => column.lastIndexOf(marker)).filter((at) => at >= headEnd),
    column.length,
  );
  const middle = column
    .slice(headEnd, tailStart)
    .replace(/<(p|span) class="caption"[\s\S]*?<\/\1>|<div class="mobile_only[^"]*">[\s\S]*?<\/div>/g, "");
  return { root: parse(column.slice(0, headEnd) + column.slice(tailStart)), extraText: fragmentText(middle) };
}

function breadcrumbs(root: HTMLElement): string[] {
  const crumbs: string[] = [];
  for (const link of root.querySelectorAll("#pathway a")) {
    const text = inlineText(link);
    if (text && text !== "首頁" && text !== crumbs.at(-1)) crumbs.push(text);
  }
  return crumbs;
}

/** The arrows under an article are image links; their alt text says which way they go. */
function seriesLink(root: HTMLElement, ...alts: string[]): string | null {
  const link = root
    .querySelectorAll("#bottomnavigation a")
    .find((a) => alts.includes(a.querySelector("img")?.getAttribute("alt")?.toLowerCase() ?? ""));
  const href = link?.getAttribute("href");
  return href && !href.startsWith("javascript:") ? (toUrl(href, BASE)?.href ?? null) : null;
}

const NOTE_NUMBER = /^\[?\s*(\d+)\s*\]?$/;

/** Footnotes start with a link back to their marker: "1", "[1]" or <sup>1</sup>. */
function footnote(note: HTMLElement): string {
  const mark = note.querySelector("a");
  const number = inlineText(mark).match(NOTE_NUMBER)?.[1];
  if (number) mark?.remove();
  const text = inlineText(note);
  return number && text ? `[${number}] ${text}` : text;
}

function takeSource(lines: string[]): string | null {
  for (let i = lines.length - 1; i >= 0; i--) {
    const match = lines[i].match(SOURCE_LINE);
    if (!match) continue;
    lines.splice(i, 1);
    return (match[1] ?? match[2]).replace(/：\s+/g, "：").trim();
  }
  return null;
}

/** Glossary pop-ups of the peace proposals are bare XHTML: <h1> and a few <p>, no site template. */
function readBarePage(html: string): Article | null {
  const root = parse(html);
  const body = root.querySelector("body") ?? root;
  const heading = body.querySelector("h1");
  if (!heading) return null;
  const title = documentTitle(html) || inlineText(heading);
  heading.remove();
  for (const element of body.querySelectorAll("script, style, noscript")) element.remove();
  const lines = paragraphs(textOf(body));
  const source = takeSource(lines);
  if (!lines.length) return null;
  return {
    title,
    section: null,
    date: isoDate(source) ?? isoDate(title),
    source,
    body: lines.join("\n"),
    footnotes: [],
    prev: null,
    next: null,
  };
}

/** The page's article, or null for link lists, the JS-only daily quotation page and pages without text. */
function readPage(html: string): Article | null {
  const column = contentColumn(html);
  if (!column) return readBarePage(html);
  const { root, extraText } = column;
  if (root.querySelector(LISTING) || root.querySelector(".daily-enc")) return null;

  const titleElement = root.querySelector("p.maintitle");
  const titleInfo = titleElement?.querySelector(".ttlinfo");
  const subtitle = inlineText(titleInfo);
  titleInfo?.remove();
  const title = inlineText(titleElement) || documentTitle(html) || inlineText(root.querySelector("h1"));
  titleElement?.remove();

  const crumbs = breadcrumbs(root);
  if (crumbs.at(-1) === title) crumbs.pop();
  const dateLine = inlineText(root.querySelector("p.datetitle"));
  const preamble = inlineText(root.querySelector(".preamble"));
  const footnotes = root.querySelectorAll("#new_footer p").map(footnote).filter(Boolean);
  const prev = seriesLink(root, "previous", "prev");
  const next = seriesLink(root, "next");

  for (const element of root.querySelectorAll(NOISE)) element.remove();
  for (const marker of root.querySelectorAll("span.endnote")) {
    const number = inlineText(marker).match(NOTE_NUMBER)?.[1];
    if (number) marker.set_content(`[${number}]`);
  }
  const lines = paragraphs(`${textOf(root)}\n${extraText}`);
  const source = takeSource(lines);
  if (!lines.length) return null;

  return {
    title,
    section: crumbs.length ? crumbs.join(" › ") : null,
    date: isoDate(dateLine) ?? isoDate(subtitle) ?? isoDate(source) ?? isoDate(preamble) ?? isoDate(title),
    source,
    body: lines.join("\n"),
    footnotes,
    prev,
    next,
  };
}

function themeLinks(html: string): string[] {
  const root = contentColumn(html)?.root ?? parse(html);
  const urls = root.querySelectorAll(".themelist a[href]").flatMap((link) => {
    const url = toUrl(link.getAttribute("href") ?? "", BASE);
    const path = url && sitePath(url);
    return path?.startsWith(THEME_INDEX_PATH) && path.endsWith(".html") ? [BASE + path] : [];
  });
  return [...new Set(urls)];
}

const NOTHING: ParsedPage = { docs: [], links: [] };

function parsePage(url: string, text: string): ParsedPage {
  const parsed = toUrl(url);
  const path = parsed && sitePath(parsed);
  if (!path) return NOTHING;
  if (path === DAILY_JSON_PATH) return { docs: dailyQuotes(text).map(dailyDoc), links: [] };
  if (path === THEME_INDEX_PATH) return { docs: [], links: themeLinks(text) };
  const article = isPagePath(path) ? readPage(text) : null;
  if (!article) return NOTHING;
  const { title, section, date, source, body } = article;
  return { docs: [{ refPath: path, url: BASE + path, title, section, date, source, body }], links: [] };
}

function fetchUrlFor(refPath: string): string | null {
  if (DAILY_REF.test(refPath)) return dailyRef(refPath) ? BASE + DAILY_JSON_PATH : null;
  return SAFE_PATH.test(refPath) && isPagePath(refPath) ? BASE + refPath : null;
}

function refPathFor(url: URL): string | null {
  const path = sitePath(url);
  return path && isPagePath(path) ? path : null;
}

function articleFor(refPath: string, text: string): Article | null {
  if (!DAILY_REF.test(refPath)) return readPage(text);
  const day = dailyRef(refPath);
  const quote = day && dailyQuotes(text).find((q) => q.month === day.month && q.day === day.day);
  return quote ? dailyArticle(quote) : null;
}

export const daisakuikeda: IndexedSite = {
  id: "daisakuikeda",
  label: "池田大作官方網站",
  sitemapUrl: `${BASE}google-sitemap.xml`,
  parserVersion: 1,
  extraUrls: [BASE + DAILY_JSON_PATH, BASE + THEME_INDEX_PATH],
  parseSitemap,
  crawlPlan,
  parsePage,
  fetchUrlFor,
  refPathFor,
  articleFor,
};
