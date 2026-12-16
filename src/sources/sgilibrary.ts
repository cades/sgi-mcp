import { dashToNull, type HTMLElement, inlineText, parse, textOf } from "../html.ts";

export const SGILIBRARY_ORIGIN = "https://cht.sgilibrary.org";
export const SGILIBRARY_PAGE_SIZE = 10;

/** 冊: "1"–"6" or "別冊". */
export type GoshoPageId = { volume: string; page: number };
export type GoshoField = "classical" | "vernacular" | "name";

export type Paging = { total: number; page: number; totalPages: number };
export type GoshoHit = GoshoPageId & { title: string; snippet: string };
export type SutraHit = { sutra: string; page: number; scroll: string | null; chapter: string; chapterNo: string | null };
export type DictionaryEntry = { term: string; text: string };

export type GoshoPage = GoshoPageId & {
  number: string | null;
  title: string;
  date: string | null;
  age: string | null;
  recipient: string | null;
  classical: string;
  vernacular: string;
  letterRange: { first: number; last: number };
  prev: GoshoPageId | null;
  next: GoshoPageId | null;
};

export type SutraPage = {
  page: number;
  sutra: string | null;
  scroll: string | null;
  chapter: string | null;
  chapterNo: string | null;
  original: string;
  vernacular: string;
  prev: number | null;
  next: number | null;
};

const q = encodeURIComponent;

export const goshoSearchUrl = (keywords: string, field: GoshoField, page: number) =>
  `${SGILIBRARY_ORIGIN}/letter/?pageNum=${SGILIBRARY_PAGE_SIZE}&keywords=${q(keywords)}&chose_Chinese=${field}&p=${page}`;
export const goshoPageUrl = ({ volume, page }: GoshoPageId) =>
  `${SGILIBRARY_ORIGIN}/letter_detail/${page}?volumes=${q(volume)}`;
export const sutraSearchUrl = (subject: string, page: number) =>
  `${SGILIBRARY_ORIGIN}/sutra/?pageNum=${SGILIBRARY_PAGE_SIZE}&article_name=&subject=${q(subject)}&p=${page}`;
export const sutraPageUrl = (page: number) => `${SGILIBRARY_ORIGIN}/sutra_detail/${page}`;
export const dictionaryUrl = (term: string, page: number) =>
  `${SGILIBRARY_ORIGIN}/dictionary/?pageNum=${SGILIBRARY_PAGE_SIZE}&subject=${q(term)}&p=${page}`;

function parsePaging(root: HTMLElement): Paging {
  const total = Number(inlineText(root.querySelector(".resulttxt")).match(/(\d+)\s*筆/)?.[1] ?? 0);
  const pageInput = root.querySelector('input[name="p"]');
  const page = Number(pageInput?.getAttribute("value") ?? 1);
  const totalPages = Number(pageInput?.getAttribute("max") ?? 1);
  return { total, page, totalPages };
}

const isNotFound = (root: HTMLElement) =>
  root.querySelectorAll("p.title").some((element) => inlineText(element) === "目前暫無資料");

function parseGoshoLocation(label: string): GoshoPageId | null {
  const match = label.match(/(?:第\s*(\S+?)\s*冊|(別冊))\s*，\s*第\s*(\d+)\s*頁/);
  if (!match) return null;
  return { volume: match[1] ?? match[2], page: Number(match[3]) };
}

function parseGoshoHref(href: string): GoshoPageId | null {
  const match = href.match(/\/letter_detail\/(\d+)\?(?:.*&)?volumes=([^&]+)/);
  if (!match) return null;
  return { volume: decodeURIComponent(match[2]), page: Number(match[1]) };
}

/** Detail pages put navigation in `onclick="location.href='…'"` buttons, keyed here by their label. */
function navigationButtons(root: HTMLElement): Map<string, string> {
  const buttons = new Map<string, string>();
  for (const button of root.querySelectorAll("button[onclick]")) {
    const href = button.getAttribute("onclick")?.match(/location\.href='([^']+)'/)?.[1];
    if (href) buttons.set(inlineText(button), href);
  }
  return buttons;
}

function tableRowCells(root: HTMLElement, selector: string): string[] {
  const row = root.querySelectorAll(`${selector} tr`).find((tr) => tr.querySelector("td"));
  return row ? row.querySelectorAll("td").map(inlineText) : [];
}

export function parseGoshoSearch(html: string): Paging & { hits: GoshoHit[] } {
  const root = parse(html);
  const hits: GoshoHit[] = [];
  for (const block of root.querySelectorAll(".resultsec .oneset")) {
    const location = parseGoshoLocation(inlineText(block.querySelector(".pagetxt")))
      ?? parseGoshoHref(block.querySelector(".maint a")?.getAttribute("href") ?? "");
    if (!location) continue;
    hits.push({
      ...location,
      title: inlineText(block.querySelector(".maint")),
      snippet: textOf(block.querySelector(".resultcon")),
    });
  }
  return { ...parsePaging(root), hits };
}

export function parseGoshoPage(html: string): GoshoPage | null {
  const root = parse(html);
  if (isNotFound(root)) return null;
  const location = parseGoshoLocation(inlineText(root.querySelector(".pagetxt")));
  if (!location) return null;

  const buttons = navigationButtons(root);
  const navTarget = (label: string) => parseGoshoHref(buttons.get(label) ?? "");
  const [, date = "", age = "", recipient = ""] = tableRowCells(root, ".booktable");

  return {
    ...location,
    number: inlineText(root.querySelector(".bigtitle .smallt")).match(/\((\w+)\)/)?.[1] ?? null,
    title: inlineText(root.querySelector(".bigtitle .readtitle")),
    date: dashToNull(date),
    age: dashToNull(age),
    recipient: dashToNull(recipient),
    classical: textOf(root.querySelector(".texttospeak1")),
    vernacular: textOf(root.querySelector(".texttospeak2")),
    letterRange: {
      first: navTarget("本篇的第一頁")?.page ?? location.page,
      last: navTarget("本篇的最後一頁")?.page ?? location.page,
    },
    prev: navTarget("上一頁"),
    next: navTarget("下一頁"),
  };
}

export function parseDictionarySearch(html: string): Paging & { entries: DictionaryEntry[] } {
  const root = parse(html);
  const entries = root.querySelectorAll(".resultsec .oneset").map((block) => ({
    term: inlineText(block.querySelector(".maint")),
    text: textOf(block.querySelector(".resultcon")),
  }));
  return { ...parsePaging(root), entries };
}

export function parseSutraSearch(html: string): Paging & { hits: SutraHit[] } {
  const root = parse(html);
  const hits: SutraHit[] = [];
  for (const row of root.querySelectorAll(".formtable2 tr")) {
    const cells = row.querySelectorAll("td").map(inlineText);
    if (cells.length < 5) continue;
    const [sutra, page, scroll, chapter, chapterNo] = cells;
    hits.push({ sutra, page: Number(page), scroll: dashToNull(scroll), chapter, chapterNo: dashToNull(chapterNo) });
  }
  return { ...parsePaging(root), hits };
}

export function parseSutraPage(html: string): SutraPage | null {
  const root = parse(html);
  if (isNotFound(root)) return null;
  const page = Number(inlineText(root.querySelector(".pagetxt")).match(/第\s*(\d+)\s*頁/)?.[1]);
  if (!page) return null;

  const buttons = navigationButtons(root);
  const navTarget = (label: string) => {
    const target = Number(buttons.get(label)?.match(/\/sutra_detail\/(\d+)/)?.[1]);
    return target || null;
  };
  const [sutra = "", scroll = "", chapter = "", chapterNo = ""] = tableRowCells(root, ".booktable");

  return {
    page,
    sutra: dashToNull(sutra),
    scroll: dashToNull(scroll),
    chapter: dashToNull(chapter),
    chapterNo: dashToNull(chapterNo),
    original: textOf(root.querySelector(".texttospeak1")),
    vernacular: textOf(root.querySelector(".texttospeak2")),
    prev: navTarget("上一頁"),
    next: navTarget("下一頁"),
  };
}
