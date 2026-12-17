import { parseArgs } from "node:util";
import { z } from "zod";
import { CRAWL_DEFAULTS, crawlTick } from "./crawler.ts";
import { type Db, indexStatus } from "./db.ts";
import { type FetchPage, type FetchText, SourceError } from "./http.ts";
import { DEFINE_INPUT, READ_INPUT, SEARCH_INPUT } from "./inputs.ts";
import type { IndexedSite } from "./sources/indexed-site.ts";
import { INDEXED_SITES } from "./sources/indexed-sites.ts";
import { define, read, SEARCH_SOURCES, search } from "./tools.ts";

export type CliDeps = {
  fetchText: FetchText;
  fetchPage: FetchPage;
  /** The local index, or null when it does not exist yet and `create` is false. */
  openIndex: (create: boolean) => Promise<Db | null>;
  indexPath: string;
  sites?: readonly IndexedSite[];
  sleep?: (ms: number) => Promise<void>;
  out: (text: string) => void;
  err: (text: string) => void;
};

class UsageError extends Error {}

const PAGES_PER_TICK = 10;
const PROGRESS_EVERY_PAGES = 50;

const usage = (indexPath: string) => `用法：node sgi.mjs <指令> [參數]

  search <關鍵字…> [--sources ${SEARCH_SOURCES.join(",")}] [--page N]
  read <ref 或網址> [--part N]
  define <詞> [--page N]
  index    建立或更新本機索引（sokaglobal、daisakuikeda），第一次約 35 分鐘；中斷了可以再跑
  status   看本機索引建到哪裡

結果是 JSON，欄位跟 MCP 版的同名工具一樣。
本機索引：${indexPath}（可用環境變數 SGI_INDEX 換位置）`;

const OPTIONS = {
  sources: { type: "string" },
  page: { type: "string" },
  part: { type: "string" },
} as const;

const optionalNumber = (text: string | undefined) => (text === undefined ? undefined : Number(text));

async function siteStatus(db: Db | null, sites: readonly IndexedSite[], indexPath: string) {
  if (!db) return { index: indexPath, built: false };
  const now = Date.now();
  const rows = await Promise.all(
    sites.map(async (site) => {
      const [{ checked, pending }, docs] = await Promise.all([
        indexStatus(db, site.id, now),
        db.prepare("SELECT count(*) AS n FROM docs WHERE site = ?").bind(site.id).first<{ n: number }>(),
      ]).catch((error: unknown) => {
        if (String(error).includes("no such table")) return [{ checked: false, pending: 0 }, { n: 0 }] as const;
        throw error;
      });
      return { source: site.label, docs: docs?.n ?? 0, pending, built: checked };
    }),
  );
  return { index: indexPath, built: rows.some((row) => row.built), sites: rows };
}

async function buildIndex(deps: CliDeps, sites: readonly IndexedSite[], sleep: (ms: number) => Promise<void>) {
  const db = await deps.openIndex(true);
  if (!db) throw new Error("無法建立索引檔");
  deps.err(`索引存在 ${deps.indexPath}，每秒最多抓 1 頁。`);
  let fetched = 0;
  for (;;) {
    const report = await crawlTick(db, [...sites], deps.fetchPage, { pagesPerRun: PAGES_PER_TICK, sleep });
    if (report.action === "sitemap") {
      deps.err(`${report.site}：${report.outcome}`);
    } else {
      if (report.pages.length === 0) break;
      const before = fetched;
      fetched += report.pages.length;
      if (Math.floor(fetched / PROGRESS_EVERY_PAGES) > Math.floor(before / PROGRESS_EVERY_PAGES)) {
        const status = await siteStatus(db, sites, deps.indexPath);
        const pending = status.sites?.reduce((sum, site) => sum + site.pending, 0) ?? 0;
        deps.err(`已抓 ${fetched} 頁，還有 ${pending} 頁`);
      }
    }
    await sleep(CRAWL_DEFAULTS.delayMs);
  }
  return siteStatus(db, sites, deps.indexPath);
}

async function run(argv: string[], deps: CliDeps): Promise<unknown> {
  const sites = deps.sites ?? INDEXED_SITES;
  const sleep = deps.sleep ?? ((ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms)));
  const { values, positionals } = parseArgs({ args: argv, options: OPTIONS, allowPositionals: true });
  const [command, ...words] = positionals;
  switch (command) {
    case "search": {
      const input = SEARCH_INPUT.parse({
        query: words.join(" "),
        sources: values.sources?.split(",").map((source) => source.trim()).filter(Boolean),
        page: optionalNumber(values.page),
      });
      return search(deps.fetchText, input, await deps.openIndex(false));
    }
    case "read":
      return read(deps.fetchText, READ_INPUT.parse({ ref: words.join(" "), part: optionalNumber(values.part) }));
    case "define":
      return define(deps.fetchText, DEFINE_INPUT.parse({ term: words.join(" "), page: optionalNumber(values.page) }));
    case "index":
      return buildIndex(deps, sites, sleep);
    case "status":
      return siteStatus(await deps.openIndex(false), sites, deps.indexPath);
    default:
      throw new UsageError(command ? `不認得的指令：${command}` : "");
  }
}


function describe(error: unknown) {
  if (error instanceof z.ZodError) return `輸入不合格：\n${z.prettifyError(error)}`;
  if (error instanceof SourceError) return error.message;
  const message = error instanceof Error ? error.message : String(error);
  return (error as { code?: string }).code?.startsWith("ERR_PARSE_ARGS") ? message : `查詢失敗：${message}`;
}

/** Runs one command and returns the exit code: results go to `out` as JSON, problems to `err`. */
export async function runCli(argv: string[], deps: CliDeps): Promise<number> {
  if (argv.length === 0 || ["help", "--help", "-h"].includes(argv[0])) {
    deps.out(usage(deps.indexPath));
    return 0;
  }
  try {
    deps.out(JSON.stringify(await run(argv, deps)));
    return 0;
  } catch (error) {
    if (error instanceof UsageError) {
      deps.err(`${error.message}\n\n${usage(deps.indexPath)}`);
    } else {
      deps.err(describe(error));
    }
    return 1;
  }
}
