import { McpServer } from "@modelcontextprotocol/server";
import type { Db } from "./db.ts";
import { type FetchText, SourceError } from "./http.ts";
import { REF_FORMATS } from "./refs.ts";
import INSTRUCTIONS from "../guide/rules.md?raw";
import { DEFINE_INPUT, READ_INPUT, SEARCH_INPUT } from "./inputs.ts";
import { define, read, search } from "./tools.ts";

const asText = (value: unknown) => ({ content: [{ type: "text" as const, text: JSON.stringify(value) }] });

async function respond(run: () => Promise<unknown>) {
  try {
    return asText(await run());
  } catch (error) {
    const message = error instanceof SourceError ? error.message : `查詢失敗：${error instanceof Error ? error.message : String(error)}`;
    return { content: [{ type: "text" as const, text: message }], isError: true };
  }
}

export function createServer(fetchText: FetchText, db: Db | null = null) {
  const server = new McpServer({ name: "創價學會官方資料", version: "0.1.0" }, { instructions: INSTRUCTIONS });
  const annotations = { readOnlyHint: true, openWorldHint: true };

  server.registerTool(
    "search",
    {
      title: "查詢創價學會官方資料",
      description:
        "用關鍵字查御書（篇名、文言文、白話文一起查）、法華經並開結（原文）、台灣創價學會的文章，以及創價學會全球網、池田大作官方網站的文章和箴言。" +
        "只回標題、出處、摘要和 refs；要讀全文用 read。每個來源一次最多約 10 筆，用 page 翻頁，sources 裡 has_more 是 true 才有下一頁。",
      inputSchema: SEARCH_INPUT,
      annotations,
    },
    (input) => respond(() => search(fetchText, input, db)),
  );

  server.registerTool(
    "read",
    {
      title: "讀原文",
      description:
        `讀一頁御書（文言文＋白話文）、一頁法華經（原文＋語體文），或一篇台灣創價學會、創價學會全球網、池田大作官方網站的文章（每次都從官網現抓）。` +
        `ref 用 search 結果裡的 refs（格式：${REF_FORMATS}），也可以直接給這些網站的內文頁網址。` +
        "御書和法華經一次一頁，用回傳的 next／prev 讀前後頁；其他文章太長時分段，用 part 讀下一段，系列文章用 next／prev 讀前後篇。",
      inputSchema: READ_INPUT,
      annotations,
    },
    (input) => respond(() => read(fetchText, input)),
  );

  server.registerTool(
    "define",
    {
      title: "查佛教哲學大辭典",
      description:
        "查佛教哲學大辭典的條目。完全相符的條目全文放在 entry，其他相關詞只列開頭，要看全文就用那個詞再查一次。",
      inputSchema: DEFINE_INPUT,
      annotations,
    },
    (input) => respond(() => define(fetchText, input)),
  );

  return server;
}
