import {
  AuthorizationError,
  CimdFetchError,
  type ConsentDescription,
  type OAuthHelpers,
} from "@cloudflare/workers-oauth-provider";
import { keyFingerprint, matchesKey } from "./auth.ts";

export const SCOPES = ["mcp:read", "offline_access"];

// Each deployment belongs to one person: whoever knows MCP_KEY.
const OWNER = "owner";

type AuthorizeEnv = { MCP_KEY?: string; OAUTH_PROVIDER: OAuthHelpers };

const escape = (value: string) => value.replace(/[&<>"']/g, (char) => `&#${char.charCodeAt(0)};`);

function page(title: string, body: string, status: number, headers = new Headers()) {
  headers.set("content-type", "text/html; charset=utf-8");
  headers.set("cache-control", "no-store");
  headers.set("content-security-policy", "default-src 'none'; style-src 'unsafe-inline'; form-action 'self'; frame-ancestors 'none'");
  return new Response(
    `<!doctype html>
<html lang="zh-Hant">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${escape(title)}</title>
<style>
  body { font: 16px/1.6 system-ui, sans-serif; max-width: 32rem; margin: 2rem auto; padding: 0 1rem; color-scheme: light dark; }
  input[type=password] { width: 100%; box-sizing: border-box; font: inherit; padding: .5rem; }
  button { font: inherit; padding: .5rem 1.25rem; margin-right: .5rem; }
  .warning { font-weight: bold; }
</style>
<h1>${escape(title)}</h1>
${body}
</html>`,
    { status, headers },
  );
}

/**
 * Browsers apply the consent page's form-action to every redirect that follows the form, so a 302
 * to the app would be blocked. A page that navigates by itself is not part of the form submission.
 */
function sendBack(redirectTo: string, headers = new Headers()) {
  headers.delete("location");
  headers.set("refresh", `0;url=${redirectTo}`);
  return page("正在回到 App", `<p>沒有自動跳轉的話，請<a href="${escape(redirectTo)}">按這裡繼續</a>。</p>`, 200, headers);
}

function consentForm(details: ConsentDescription, handle: string) {
  const origin = details.clientDomain
    ? `<p>這個 App 由 <strong>${escape(details.clientDomain)}</strong> 發布。</p>`
    : "<p>這個 App 是自己註冊的，名稱沒有經過確認。</p>";
  const loopback = details.redirectIsLoopback
    ? '<p class="warning">存取權會送到你電腦上的程式。只有你剛剛自己從那個程式開始連線時，才按允許。</p>'
    : "";
  return `${origin}
<p>按允許之後，查詢權限會送到 <strong>${escape(details.redirectHost)}</strong>。</p>
${loopback}
<form method="post">
  <input type="hidden" name="handle" value="${escape(handle)}">
  <p><label>請輸入你設在 Cloudflare 的 <code>MCP_KEY</code>（安裝時產生的那把鑰匙）：<br>
  <input type="password" name="key" autocomplete="current-password" required autofocus></label></p>
  <p><button name="decision" value="approve">允許</button><button name="decision" value="deny" formnovalidate>拒絕</button></p>
</form>`;
}

async function ask(request: Request, oauth: OAuthHelpers) {
  const authRequest = await oauth.parseAuthRequest(request);
  const details = await oauth.describeConsent(authRequest);
  const consent = await oauth.beginConsent(authRequest);
  return page(`允許「${details.clientName}」查詢創價學會官方資料？`, consentForm(details, consent.handle), 200, consent.headers);
}

async function decide(request: Request, oauth: OAuthHelpers, key: string) {
  const form = await request.formData();
  const handle = String(form.get("handle") ?? "");

  if (form.get("decision") !== "approve") {
    const denied = await oauth.denyConsent(request, handle);
    return sendBack(denied.redirectTo, denied.headers);
  }

  if (!matchesKey(String(form.get("key") ?? ""), key)) {
    const retry = new URL(request.url);
    return page("鑰匙不對", `<p>跟 Cloudflare 上設的 <code>MCP_KEY</code> 不一樣。<a href="${escape(retry.pathname + retry.search)}">再試一次</a></p>`, 401);
  }

  const approved = await oauth.approveConsent(request, handle, { scope: SCOPES });
  const { redirectTo } = await oauth.completeAuthorization({
    request: approved.request,
    userId: OWNER,
    metadata: {},
    scope: approved.request.scope,
    props: { keyFingerprint: keyFingerprint(key) },
  });
  return sendBack(redirectTo, approved.headers);
}

export async function handleAuthorize(request: Request, env: AuthorizeEnv): Promise<Response> {
  const key = env.MCP_KEY;
  if (!key) {
    return page("還沒設鑰匙", "<p>這個 Worker 還沒設 <code>MCP_KEY</code>，所以不能授權。請先照安裝說明第 3 步設好鑰匙。</p>", 503);
  }
  try {
    return request.method === "POST" ? await decide(request, env.OAUTH_PROVIDER, key) : await ask(request, env.OAUTH_PROVIDER);
  } catch (error) {
    if (error instanceof AuthorizationError && error.redirectTo) {
      return request.method === "POST" ? sendBack(error.redirectTo) : Response.redirect(error.redirectTo, 302);
    }
    if (error instanceof AuthorizationError) return page("無法授權", `<p>${escape(error.description)}</p>`, 400);
    if (error instanceof CimdFetchError) return page("無法授權", "<p>無法確認是哪個 App 在要求授權，請稍後再試。</p>", 400);
    throw error;
  }
}
