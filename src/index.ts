import { type OAuthHelpers, OAuthProvider } from "@cloudflare/workers-oauth-provider";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { keyFingerprint, matchesKey } from "./auth.ts";
import { handleAuthorize, SCOPES } from "./authorize.ts";
import { crawlTick } from "./crawler.ts";
import type { Db } from "./db.ts";
import { createFetchPage, createFetchText } from "./http.ts";
import { createServer } from "./server.ts";
import { attachSkills } from "./skills.ts";
import { INDEXED_SITES } from "./sources/indexed-sites.ts";

type Env = { MCP_KEY?: string; DB?: Db };
type HelpersEnv = Env & { OAUTH_PROVIDER: OAuthHelpers };
type Props = { keyFingerprint?: string };

const DAY = 86_400;
const IDLE_LIMIT = 90 * DAY;

const mcpHandler = {
  async fetch(request: Request, env: HelpersEnv, ctx: { props: Props; auth: { token: string } }) {
    if (!env.MCP_KEY || ctx.props.keyFingerprint !== keyFingerprint(env.MCP_KEY)) {
      const stale = await env.OAUTH_PROVIDER.unwrapToken(ctx.auth.token);
      if (stale) await env.OAUTH_PROVIDER.revokeGrant(stale.grantId, stale.userId);
      return new Response("Unauthorized", { status: 401, headers: { "www-authenticate": 'Bearer error="invalid_token"' } });
    }
    return createMcpHandler(async () => {
      const server = createServer(createFetchText(), env.DB ?? null);
      await attachSkills(server);
      return server;
    }).fetch(request);
  },
};

const pages = {
  fetch(request: Request, env: HelpersEnv) {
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
    scopesSupported: SCOPES,
    requiredScopes: ["mcp:read"],
    resourceMetadata: { resource, authorization_servers: [origin], resource_name: "創價學會官方資料" },
    // A connection stays signed in while it is used at least once every 90 days.
    refreshTokenTTL: IDLE_LIMIT,
    refreshTokenIdleTTL: IDLE_LIMIT,
    // A registration is renewed only in the second half of its lifetime, so anything
    // shorter than twice the idle limit can expire under a connection that is still valid.
    clientRegistrationTTL: 2 * IDLE_LIMIT,
    // Claude Code, Codex CLI and claude.ai's API-key option send MCP_KEY itself as the bearer token.
    resolveExternalToken: async ({ token, env }) => (matchesKey(token, env.MCP_KEY) ? { props: { keyFingerprint: keyFingerprint(token) }, audience: resource } : null),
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
