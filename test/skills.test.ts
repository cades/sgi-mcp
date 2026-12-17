import assert from "node:assert/strict";
import { test } from "node:test";
import { createMcpHandler } from "@modelcontextprotocol/server";
import { memorySkillFiles, SkillsExtension } from "@modelcontextprotocol/server/ext/skills";
import worker from "../src/index.ts";
import { createServer } from "../src/server.ts";
import { attachSkills, section, skillCatalog, skillFiles, skillMarkdown, SKILLS } from "../src/skills.ts";
import { memoryKv } from "./memory-kv.ts";

const NAMES = ["verify-quote", "gosho-study", "explain-term", "ikeda-guidance"];
const KEY = "correct-horse-battery-staple-0123456789";

/** Sends one JSON-RPC request to the Worker's /mcp the way an older client (protocol 2025-06-18) would. */
async function rpc(method: string, params: Record<string, unknown>, authorization: string | null = `Bearer ${KEY}`) {
  const request = new Request("https://sgi-mcp.example.workers.dev/mcp", {
    method: "POST",
    headers: {
      "content-type": "application/json",
      accept: "application/json, text/event-stream",
      "mcp-protocol-version": "2025-06-18",
      ...(authorization ? { authorization } : {}),
    },
    body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
  });
  const env = { MCP_KEY: KEY, OAUTH_KV: memoryKv() };
  const ctx = { waitUntil() {}, passThroughOnException() {}, props: {} };
  const response = await (worker.fetch as (r: Request, e: unknown, c: unknown) => Promise<Response>)(request, env, ctx);
  const text = await response.text();
  const data = text.split("\n").find((line) => line.startsWith("data: "));
  return { status: response.status, result: data ? JSON.parse(data.slice("data: ".length)).result : undefined };
}

test("section cuts one heading up to the next", () => {
  const markdown = "# T\n\n## A\nx\n\n## B\ny";
  assert.equal(section(markdown, "A"), "## A\nx");
  assert.equal(section(markdown, "B"), "## B\ny");
  assert.throws(() => section("## A\nx", "C"), /C/);
});

test("every skill finds its workflow section", () => {
  const files = skillFiles();
  assert.deepEqual(Object.keys(files), NAMES.map((name) => `${name}/SKILL.md`));
  for (const skill of SKILLS) {
    const text = files[`${skill.name}/SKILL.md`]!;
    assert.ok(text.includes("## 哪個來源查什麼"), skill.name);
    assert.ok(text.includes(`## ${skill.heading}`), skill.name);
    for (const other of SKILLS.filter((s) => s !== skill)) {
      assert.ok(!text.includes(`## ${other.heading}`), `${skill.name} also has ${other.heading}`);
    }
  }
});

test("catalog serves the four skills", async () => {
  const names = (await skillCatalog()).entries.map((entry) => entry.frontmatter.name);
  assert.deepEqual(names.toSorted(), NAMES.toSorted());
});

test("descriptions with quotes still parse", async () => {
  const description = '含 "引號"、\\ 和 a: b';
  const skill = { name: "quoted", heading: "A", description };
  const catalog = await SkillsExtension.load(memorySkillFiles({ "quoted/SKILL.md": skillMarkdown(skill, "## 哪個來源查什麼\nt\n\n## A\nx") }), { strict: true });
  assert.equal(catalog.entries[0]!.frontmatter.description, description);
});

test("worker advertises the skills extension", async () => {
  const { result } = await rpc("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.ok(result.capabilities.extensions?.["io.modelcontextprotocol/skills"], JSON.stringify(result.capabilities));
});

test("worker lists and serves the skills", async () => {
  const list = await rpc("skills/list", {});
  assert.deepEqual(list.result.skills.map((s: { frontmatter: { name: string } }) => s.frontmatter.name).toSorted(), NAMES.toSorted());
  const read = await rpc("resources/read", { uri: "skill://gosho-study/SKILL.md" });
  assert.ok(read.result.contents[0].text.includes("## 準備御書研讀"));
});

test("skills need the key too", async () => {
  assert.equal((await rpc("skills/list", {}, null)).status, 401);
});

test("worker serves one skill by uri", async () => {
  const { result } = await rpc("skills/get", { uri: "skill://verify-quote/SKILL.md" });
  assert.equal(result.skill.frontmatter.name, "verify-quote");
});

test("tools keep working when the skills fail to load", async (t) => {
  const logged = t.mock.method(console, "error", () => {});
  const handler = createMcpHandler(async () => {
    const server = createServer(async () => "");
    await attachSkills(server, () => Promise.reject(new Error("broken SKILL.md")));
    return server;
  });
  const post = async (method: string, params: Record<string, unknown>) => {
    const response = await handler.fetch(
      new Request("https://sgi-mcp.example.workers.dev/mcp", {
        method: "POST",
        headers: { "content-type": "application/json", accept: "application/json, text/event-stream", "mcp-protocol-version": "2025-06-18" },
        body: JSON.stringify({ jsonrpc: "2.0", id: 1, method, params }),
      }),
    );
    const data = (await response.text()).split("\n").find((line) => line.startsWith("data: "))!;
    return JSON.parse(data.slice("data: ".length)).result;
  };
  const tools = await post("tools/list", {});
  assert.deepEqual(tools.tools.map((tool: { name: string }) => tool.name), ["search", "read", "define"]);
  const init = await post("initialize", { protocolVersion: "2025-06-18", capabilities: {}, clientInfo: { name: "test", version: "1" } });
  assert.equal(init.capabilities.extensions, undefined);
  assert.equal(logged.mock.callCount(), 2);
});
