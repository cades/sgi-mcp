export const ALLOWED_HOSTS = ["cht.sgilibrary.org", "www.twsgi.org.tw", "www.sokaglobal.org", "www.daisakuikeda.org"];

export type FetchText = (url: string) => Promise<string>;

/** `text` is null when the page is unchanged (304) or the request failed. */
export type PageResponse = { status: number; etag: string | null; text: string | null };
export type FetchPage = (url: string, etag: string | null) => Promise<PageResponse>;

export const USER_AGENTS = {
  server: "sgi-sources/0.1 (self-hosted MCP server; personal study use)",
  cli: "sgi-sources/0.1 (command-line skill; personal study use)",
};
const TIMEOUT_MS = 15_000;
const MAX_CHARS = 2_000_000;

export class SourceError extends Error {}

export function assertAllowedUrl(url: string): URL {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" || !ALLOWED_HOSTS.includes(parsed.hostname)) {
    throw new SourceError(`只接受這些網站：${ALLOWED_HOSTS.join("、")}`);
  }
  return parsed;
}

export function createFetchText(fetchImpl: typeof fetch = fetch, userAgent = USER_AGENTS.server): FetchText {
  return async (url) => {
    assertAllowedUrl(url);
    const response = await fetchImpl(url, {
      headers: { "user-agent": userAgent, accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.url) assertAllowedUrl(response.url);
    if (!response.ok) throw new SourceError(`${new URL(url).hostname} 回應 HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_CHARS) throw new SourceError("頁面太大，不處理");
    return text;
  };
}

export function createFetchPage(fetchImpl: typeof fetch = fetch, userAgent = USER_AGENTS.server): FetchPage {
  return async (url, etag) => {
    assertAllowedUrl(url);
    const response = await fetchImpl(url, {
      headers: { "user-agent": userAgent, ...(etag ? { "if-none-match": etag } : {}) },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.url) assertAllowedUrl(response.url);
    if (!response.ok) {
      await response.body?.cancel();
      return { status: response.status, etag: null, text: null };
    }
    const text = await response.text();
    if (text.length > MAX_CHARS) throw new SourceError("頁面太大，不處理");
    return { status: response.status, etag: response.headers.get("etag"), text };
  };
}
