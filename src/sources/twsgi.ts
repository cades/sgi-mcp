import { HTMLElement, inlineText, parse, textOf } from "../html.ts";

export const TWSGI_ORIGIN = "https://www.twsgi.org.tw";

export type TwsgiHit = { id: string; title: string; date: string | null };
export type TwsgiArticle = { title: string; date: string | null; body: string };

const q = encodeURIComponent;

/** The keyword field is really named `searchDate`; leaving out level2_id searches every news category. */
export const twsgiSearchUrl = (keyword: string, page: number) =>
  `${TWSGI_ORIGIN}/index-news.php?searchDate=${q(keyword)}&page=${page}`;
export const twsgiNewsUrl = (id: string) => `${TWSGI_ORIGIN}/index-news-detail.php?n_id=${id}`;
export const twsgiBuddhaUrl = (id: string) => `${TWSGI_ORIGIN}/buddha-detail.php?b_id=${id}`;

const DATE = /(\d{4}-\d{2}-\d{2})\s*發布/;

export function parseTwsgiSearch(html: string): { page: number; hasMore: boolean; hits: TwsgiHit[] } {
  const root = parse(html);
  const hits: TwsgiHit[] = [];
  for (const item of root.querySelectorAll(".greybox2 li")) {
    const link = item.querySelector('a[href*="n_id="]');
    const id = link?.getAttribute("href")?.match(/n_id=(\d+)/)?.[1];
    if (!link || !id) continue;
    hits.push({ id, title: inlineText(link), date: inlineText(item).match(DATE)?.[1] ?? null });
  }
  const page = Number(inlineText(root.querySelector(".Chi-PageNo")).match(/\[\s*(\d+)\s*\]/)?.[1] ?? 1);
  const hasMore = root.querySelectorAll('a[title="下一頁"]').length > 0;
  return { page, hasMore, hits };
}

const childRows = (table: HTMLElement) =>
  table.childNodes.filter((node): node is HTMLElement => node instanceof HTMLElement && node.tagName === "TR");

/** News and Buddhism-study pages share one layout: row 1 holds date and title, row 2 the body. */
export function parseTwsgiArticle(html: string): TwsgiArticle | null {
  const table = parse(html).querySelector("table.maintext100");
  if (!table) return null;
  const [header, content] = childRows(table);
  const title = inlineText(header?.querySelector(".aboutTit2, .enewslinkCopy"));
  const date = inlineText(header).match(DATE)?.[1] ?? null;
  const body = textOf(content?.querySelector('td[colspan="2"]'));
  if (!title && !date && !body) return null;
  return { title, date, body };
}
