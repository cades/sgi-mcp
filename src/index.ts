import { createMcpHandler } from "@modelcontextprotocol/server";
import { isAuthorized } from "./auth.ts";
import { crawlTick } from "./crawler.ts";
import type { Db } from "./db.ts";
import { createFetchPage, createFetchText } from "./http.ts";
import { createServer } from "./server.ts";
import { INDEXED_SITES } from "./sources/indexed-sites.ts";

type Env = { MCP_KEY?: string; DB?: Db };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/mcp") return new Response("Not found", { status: 404 });
    if (!isAuthorized(request, env.MCP_KEY)) {
      return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": "Bearer" } });
    }
    const fetchText = createFetchText();
    return createMcpHandler(() => createServer(fetchText, env.DB ?? null)).fetch(request);
  },

  async scheduled(_controller: unknown, env: Env): Promise<void> {
    if (!env.DB) return;
    const report = await crawlTick(env.DB, [...INDEXED_SITES], createFetchPage());
    console.log(JSON.stringify(report));
  },
};
