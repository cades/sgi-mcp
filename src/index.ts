import { createMcpHandler } from "@modelcontextprotocol/server";
import { isAuthorized } from "./auth.ts";
import { createFetchText } from "./http.ts";
import { createServer } from "./server.ts";

type Env = { MCP_KEY: string };

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    if (new URL(request.url).pathname !== "/mcp") return new Response("Not found", { status: 404 });
    if (!isAuthorized(request, env.MCP_KEY)) {
      return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": "Bearer" } });
    }
    const fetchText = createFetchText();
    return createMcpHandler(() => createServer(fetchText)).fetch(request);
  },
};
