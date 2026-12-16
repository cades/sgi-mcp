/** A page's readable content, as `read` returns it and as the index stores it. */
export type Article = {
  title: string;
  /** Breadcrumb trail without 首頁 and without the page's own title, joined with " › ". */
  section: string | null;
  /** YYYY-MM-DD, only when the page states it. */
  date: string | null;
  /** The 出處 line, e.g. 「摘自《新人間革命》第十七卷〈希望〉」. */
  source: string | null;
  /** Paragraphs separated by "\n"; no navigation, share buttons, captions or footnotes. */
  body: string;
  footnotes: string[];
  /** Absolute URLs of the previous and next page in a series. */
  prev: string | null;
  next: string | null;
  /** The page to show people when it differs from the URL that was fetched, e.g. for an entry of a JSON feed. */
  url?: string;
};

/** One searchable unit. `refPath` is what follows "<site id>/" in a ref, e.g. "main/philos/buddhist/buddh-01.html". */
export type IndexedDoc = Pick<Article, "title" | "section" | "date" | "source" | "body"> & {
  refPath: string;
  /** The page a person opens to check the text. */
  url: string;
};

/** What one fetched page or JSON feed adds to the index: documents, and links to crawl as well. */
export type ParsedPage = { docs: IndexedDoc[]; links: string[] };

/** 1 = Ikeda Sensei's own words and study material, 2 = introductions and background, 3 = news, events, media. */
export type Tier = 1 | 2 | 3;

export type CrawlPlan = {
  /**
   * Lower crawls first; both sites share one scale: 0 JSON feeds, 5–19 study material and Ikeda Sensei's writings,
   * 20–39 background and introductions, 40–99 other pages and media, 100 news and events.
   */
  priority: number;
  tier: Tier;
};

export type SitemapEntry = { url: string; lastmod: string | null };

export interface IndexedSite {
  id: "sokaglobal" | "daisakuikeda";
  /** Shown to people, e.g. 創價學會全球網. */
  label: string;
  sitemapUrl: string;
  /** Bump when parsing changes so every page is fetched and parsed again. */
  parserVersion: number;
  /** URLs outside the sitemap that the crawler fetches too, such as JSON feeds and pages that list other pages. */
  extraUrls: string[];
  parseSitemap(xml: string): SitemapEntry[];
  /** How to crawl a URL; null means it is not indexed. */
  crawlPlan(url: string): CrawlPlan | null;
  parsePage(url: string, text: string): ParsedPage;
  /** The URL `read` fetches for a ref path, or null when the path is not valid. */
  fetchUrlFor(refPath: string): string | null;
  /** The ref path for a URL on this site, or null. */
  refPathFor(url: URL): string | null;
  /** The article that a ref path names, out of the text fetched from fetchUrlFor(refPath). */
  articleFor(refPath: string, text: string): Article | null;
}
