export const ALLOWED_HOSTS = ["cht.sgilibrary.org", "www.twsgi.org.tw"];

export type FetchText = (url: string) => Promise<string>;

const USER_AGENT = "sgi-mcp/0.1 (self-hosted MCP server; personal study use)";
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

export function createFetchText(fetchImpl: typeof fetch = fetch): FetchText {
  return async (url) => {
    assertAllowedUrl(url);
    const response = await fetchImpl(url, {
      headers: { "user-agent": USER_AGENT, accept: "text/html" },
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (response.url) assertAllowedUrl(response.url);
    if (!response.ok) throw new SourceError(`${new URL(url).hostname} 回應 HTTP ${response.status}`);
    const text = await response.text();
    if (text.length > MAX_CHARS) throw new SourceError("頁面太大，不處理");
    return text;
  };
}
