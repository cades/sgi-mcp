import { type OAuthHelpers, OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { matchesKey } from "./auth.ts";
import { handleAuthorize, SCOPES } from "./authorize.ts";
import { crawlTick } from "./crawler.ts";
import type { Db } from "./db.ts";
import { createFetchPage, createFetchText } from "./http.ts";
import { createServer } from "./server.ts";
import { INDEXED_SITES } from "./sources/indexed-sites.ts";

type Env = { MCP_KEY?: string; DB?: Db };

const DAY = 86_400;

const mcpHandler = {
  fetch(request: Request, env: Env) {
    return createMcpHandler(() => createServer(createFetchText(), env.DB ?? null)).fetch(request);
  },
};

const pages = {
  fetch(request: Request, env: Env & { OAUTH_PROVIDER: OAuthHelpers }) {
    if (new URL(request.url).pathname === "/authorize") return handleAuthorize(request, env);
    return new Response("Not found", { status: 404 });
  },
};

// Every friend deploys their own copy at their own address, so the OAuth resource is
// whatever origin the request arrived on rather than a URL fixed in the code.
function createProvider(origin: string) {
  const resource = `${origin}/mcp`;
  return new OAuthProvider<Env>({
    apiRoute: "/mcp",
    apiHandler: mcpHandler,
    defaultHandler: pages,
    authorizeEndpoint: "/authorize",
    tokenEndpoint: "/oauth/token",
    clientRegistrationEndpoint: "/oauth/register",
    clientIdMetadataDocumentEnabled: true,
    scopesSupported: SCOPES,
    requiredScopes: ["mcp:read"],
    resourceMetadata: { resource, authorization_servers: [origin], resource_name: "創價學會官方資料" },
    // A connection stays signed in while it is used at least once a month.
    refreshTokenIdleTTL: 30 * DAY,
    // Claude Code, Codex CLI and claude.ai's API-key option send MCP_KEY itself as the bearer token.
    resolveExternalToken: async ({ token, env }) => (matchesKey(token, env.MCP_KEY) ? { props: {}, audience: resource } : null),
  });
}

const providers = new Map<string, OAuthProvider<Env>>();

function providerFor(request: Request) {
  const origin = new URL(request.url).origin;
  let provider = providers.get(origin);
  if (!provider) providers.set(origin, (provider = createProvider(origin)));
  return provider;
}

export default {
  fetch(request: Request, env: Env, ctx: Parameters<OAuthProvider<Env>["fetch"]>[2]): Promise<Response> {
    return providerFor(request).fetch(request, env, ctx);
  },

  async scheduled(_controller: unknown, env: Env): Promise<void> {
    if (!env.DB) return;
    const report = await crawlTick(env.DB, [...INDEXED_SITES], createFetchPage());
    console.log(JSON.stringify(report));
  },
};
