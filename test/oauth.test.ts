import assert from "node:assert/strict";
import { createHash, randomBytes } from "node:crypto";
import { test } from "node:test";
import worker from "../src/index.ts";
import { memoryKv } from "./memory-kv.ts";

const ORIGIN = "https://sgi-mcp.example.workers.dev";
const MCP_URL = `${ORIGIN}/mcp`;
const KEY = "correct-horse-battery-staple-0123456789";
const CHATGPT_CALLBACK = "https://chatgpt.com/connector_platform_oauth_redirect";

const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };

function setup(env: { MCP_KEY?: string } = { MCP_KEY: KEY }) {
  const fullEnv: { MCP_KEY?: string; OAUTH_KV: unknown } = { ...env, OAUTH_KV: memoryKv() };
  const call = (path: string, init?: RequestInit) =>
    (worker.fetch as (r: Request, e: unknown, c: unknown) => Promise<Response>)(new Request(new URL(path, ORIGIN), init), fullEnv, ctx);
  return { call, env: fullEnv };
}

const initialize = (authorization?: string): RequestInit => ({
  method: "POST",
  headers: {
    "content-type": "application/json",
    accept: "application/json, text/event-stream",
    ...(authorization ? { authorization } : {}),
  },
  body: JSON.stringify({
    jsonrpc: "2.0",
    id: 1,
    method: "initialize",
    params: { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } },
  }),
});

const base64url = (bytes: Buffer) => bytes.toString("base64url");

async function register(call: ReturnType<typeof setup>["call"], clientName = "ChatGPT") {
  const response = await call("/oauth/register", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ client_name: clientName, redirect_uris: [CHATGPT_CALLBACK], token_endpoint_auth_method: "none" }),
  });
  assert.equal(response.status, 201, await response.clone().text());
  return ((await response.json()) as { client_id: string }).client_id;
}

/** Opens the consent page the way ChatGPT's sign-in window would. */
async function openConsent(call: ReturnType<typeof setup>["call"], clientId: string) {
  const verifier = base64url(randomBytes(32));
  const query = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: CHATGPT_CALLBACK,
    code_challenge: base64url(createHash("sha256").update(verifier).digest()),
    code_challenge_method: "S256",
    state: "state-123",
    resource: MCP_URL,
    scope: "mcp:read offline_access",
  });
  const path = `/authorize?${query}`;
  const page = await call(path);
  const html = await page.text();
  const handle = html.match(/name="handle" value="([^"]+)"/)?.[1];
  const cookie = (page.headers.get("set-cookie") ?? "").split(";")[0];
  return { page, html, handle, cookie, path, verifier };
}

function submit(call: ReturnType<typeof setup>["call"], consent: Awaited<ReturnType<typeof openConsent>>, fields: Record<string, string>) {
  return call(consent.path, {
    method: "POST",
    headers: { cookie: consent.cookie, "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ handle: consent.handle ?? "", ...fields }),
    redirect: "manual",
  });
}

/** Where the page shown after pressing a button sends the browser. */
function sentBackTo(response: Response) {
  return new URL(response.headers.get("refresh")?.match(/^0;url=(.+)$/)?.[1] ?? "");
}

test("沒帶鑰匙的 /mcp 回 401，並指向這個 Worker 自己的 OAuth 說明", async () => {
  const { call } = setup();
  const response = await call("/mcp", initialize());
  assert.equal(response.status, 401);
  assert.match(response.headers.get("www-authenticate") ?? "", /resource_metadata="https:\/\/sgi-mcp\.example\.workers\.dev\/\.well-known\/oauth-protected-resource\/mcp"/);

  const resource = (await (await call("/.well-known/oauth-protected-resource/mcp")).json()) as Record<string, unknown>;
  assert.equal(resource.resource, MCP_URL);
  assert.deepEqual(resource.authorization_servers, [ORIGIN]);

  const server = (await (await call("/.well-known/oauth-authorization-server")).json()) as Record<string, unknown>;
  assert.equal(server.issuer, ORIGIN);
  assert.equal(server.registration_endpoint, `${ORIGIN}/oauth/register`);
  assert.deepEqual(server.code_challenge_methods_supported, ["S256"]);
  assert.ok((server.scopes_supported as string[]).includes("offline_access"));
});

test("固定鑰匙（Authorization: Bearer）照樣能用，錯的擋掉", async () => {
  const { call } = setup();
  assert.equal((await call("/mcp", initialize(`Bearer ${KEY}`))).status, 200);
  for (const header of ["Bearer wrong", `Bearer ${KEY}-and-more`, "Bearer "]) {
    assert.equal((await call("/mcp", initialize(header))).status, 401, header);
  }
});

test("ChatGPT 的流程：註冊、輸入鑰匙同意、換 token、用 token 呼叫 /mcp", async () => {
  const { call } = setup();
  const clientId = await register(call);
  const consent = await openConsent(call, clientId);
  assert.equal(consent.page.status, 200);
  assert.match(consent.html, /ChatGPT/);
  assert.match(consent.html, /chatgpt\.com/);
  assert.match(consent.page.headers.get("content-security-policy") ?? consent.page.headers.get("x-frame-options") ?? "", /frame-ancestors 'none'|DENY/i);

  const wrong = await submit(call, consent, { decision: "approve", key: "not-the-key" });
  assert.equal(wrong.status, 401);
  assert.match(await wrong.text(), /鑰匙不對/);

  const approved = await submit(call, consent, { decision: "approve", key: KEY });
  const location = sentBackTo(approved);
  assert.equal(`${location.origin}${location.pathname}`, CHATGPT_CALLBACK);
  assert.equal(location.searchParams.get("state"), "state-123");
  assert.equal(location.searchParams.get("iss"), ORIGIN);

  const tokens = await exchangeCode(call, clientId, consent, location);
  assert.ok(tokens.refresh_token, "要有 refresh token，ChatGPT 才不用每小時重新授權");

  assert.equal((await call("/mcp", initialize(`Bearer ${tokens.access_token}`))).status, 200);
});

async function exchangeCode(
  call: ReturnType<typeof setup>["call"],
  clientId: string,
  consent: Awaited<ReturnType<typeof openConsent>>,
  location: URL,
) {
  const response = await call("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      grant_type: "authorization_code",
      code: location.searchParams.get("code") ?? "",
      redirect_uri: CHATGPT_CALLBACK,
      client_id: clientId,
      code_verifier: consent.verifier,
      resource: MCP_URL,
    }),
  });
  assert.equal(response.status, 200, await response.clone().text());
  return { clientId, ...((await response.json()) as { access_token: string; refresh_token: string }) };
}

async function authorize(call: ReturnType<typeof setup>["call"]) {
  const clientId = await register(call);
  const consent = await openConsent(call, clientId);
  const approved = await submit(call, consent, { decision: "approve", key: KEY });
  return exchangeCode(call, clientId, consent, sentBackTo(approved));
}

const refresh = (call: ReturnType<typeof setup>["call"], tokens: { clientId: string; refresh_token: string }) =>
  call("/oauth/token", {
    method: "POST",
    headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ grant_type: "refresh_token", refresh_token: tokens.refresh_token, client_id: tokens.clientId }),
  });

test("換了鑰匙，舊鑰匙換來的 OAuth 授權就作廢，要用新鑰匙重新授權", async () => {
  const { call, env } = setup();
  const tokens = await authorize(call);
  env.MCP_KEY = "a-brand-new-key-after-the-old-one-leaked";

  assert.equal((await call("/mcp", initialize(`Bearer ${tokens.access_token}`))).status, 401);
  assert.equal((await refresh(call, tokens)).status, 400, "授權已作廢，refresh token 也不能再換新的");
  assert.equal((await call("/mcp", initialize(`Bearer ${env.MCP_KEY}`))).status, 200);
});

test("拿掉鑰匙之後，之前的 OAuth 授權也不能用", async () => {
  const { call, env } = setup();
  const tokens = await authorize(call);
  delete env.MCP_KEY;
  assert.equal((await call("/mcp", initialize(`Bearer ${tokens.access_token}`))).status, 401);
});

test("鑰匙沒換，refresh 換來的新 token 照樣能用", async () => {
  const { call } = setup();
  const tokens = await authorize(call);
  const refreshed = await refresh(call, tokens);
  assert.equal(refreshed.status, 200);
  const { access_token } = (await refreshed.json()) as { access_token: string };
  assert.equal((await call("/mcp", initialize(`Bearer ${access_token}`))).status, 200);
});

test("按拒絕不用輸入鑰匙，ChatGPT 收到 access_denied", async () => {
  const { call } = setup();
  const consent = await openConsent(call, await register(call));
  const denied = await submit(call, consent, { decision: "deny" });
  assert.equal(sentBackTo(denied).searchParams.get("error"), "access_denied");
});

test("按允許或拒絕後用網頁帶回 App，不用 302：授權頁的 form-action 'self' 會讓瀏覽器擋下送出表單後的跨站轉址", async () => {
  const { call } = setup();
  const answers: Record<string, string>[] = [{ decision: "approve", key: KEY }, { decision: "deny" }];
  for (const fields of answers) {
    const consent = await openConsent(call, await register(call));
    assert.match(consent.page.headers.get("content-security-policy") ?? "", /form-action 'self';/);
    const response = await submit(call, consent, fields);
    assert.equal(response.status, 200, fields.decision);
    const target = sentBackTo(response);
    assert.equal(`${target.origin}${target.pathname}`, CHATGPT_CALLBACK);
    const link = (await response.text()).match(/<a href="([^"]+)"/)?.[1].replaceAll("&#38;", "&");
    assert.equal(link, target.href, "沒有自動跳轉時，頁面上要有同一個連結可以按");
  }
});

test("App 自己報的名字會被跳脫，不會變成網頁裡的程式", async () => {
  const { call } = setup();
  const consent = await openConsent(call, await register(call, `<img src=x onerror=alert(1)>`));
  assert.doesNotMatch(consent.html, /<img src=x/);
  assert.match(consent.html, /&#60;img src=x/);
});

test("Worker 沒設鑰匙時，授權頁和固定鑰匙都不通", async () => {
  for (const env of [{}, { MCP_KEY: "" }]) {
    const { call } = setup(env);
    const consent = await openConsent(call, await register(call));
    assert.equal(consent.page.status, 503);
    assert.equal(consent.handle, undefined);
    assert.equal((await call("/mcp", initialize("Bearer "))).status, 401);
    assert.equal((await call("/mcp", initialize("Bearer undefined"))).status, 401);
  }
});

test("其他路徑回 404", async () => {
  const { call } = setup();
  assert.equal((await call("/")).status, 404);
});

test("OAuth 連線 90 天內用過就不會斷，超過 90 天沒用才要重新授權", async (t) => {
  t.mock.timers.enable({ apis: ["Date"], now: Date.UTC(2027, 0, 1) });
  const passDays = (days: number) => t.mock.timers.tick(days * 86_400_000);

  const { call } = setup();
  let tokens = await authorize(call);
  // 用戶端註冊只在過半之後才續期，中間插一段短的，註冊才有機會比授權先過期。
  for (const idleDays of [89, 44, 89]) {
    passDays(idleDays);
    const refreshed = await refresh(call, tokens);
    assert.equal(refreshed.status, 200, `閒置 ${idleDays} 天：${await refreshed.clone().text()}`);
    tokens = { ...tokens, ...((await refreshed.json()) as typeof tokens) };
  }

  const unused = await authorize(call);
  passDays(91);
  assert.equal((await refresh(call, unused)).status, 400);
});
