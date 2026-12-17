# 運作原理

## 整體流程

```
Claude／ChatGPT ──(鑰匙或 OAuth 通行證)──▶ 你的 Worker /mcp ──▶ 官方網站（只限白名單）
                                                │
                                                ├── 你自己的 D1（只有 sokaglobal、daisakuikeda 的索引）
                                                └── 你自己的 KV（OAuth 的 App 和通行證）
```

1. AI 呼叫你的 Worker 網址 `/mcp`，header 帶 `Authorization: Bearer <你的鑰匙>`，或帶 OAuth 通行證。都不對或沒帶，一律回 401，並告訴 AI 去哪裡走 OAuth。
2. Worker 是一個 MCP server，提供 `search`、`read`、`define` 三個工具，並附上使用規則（只根據查到的內容回答、附原文連結、查不到就說查不到）。另外提供[四個指令](mcp.md#四個指令claude-code)（查證引文、準備御書研讀、解釋名詞、找池田先生的指導），內容是 `guide/workflows.md` 的做事步驟；Claude Code 會列成 `/sgi:verify-quote` 這類指令。
3. 工具只會連到這四個網站，而且只用 https：`cht.sgilibrary.org`、`www.twsgi.org.tw`、`www.sokaglobal.org`、`www.daisakuikeda.org`。其他網址直接拒絕。
4. 抓回來的 HTML 在 Worker 裡解析成標題、出處、日期、內文，再交給 Claude。

## 兩種來源

### 即時查：sgilibrary、twsgi

這兩站有自己的搜尋功能。`search` 直接用網站的搜尋，`read` 直接抓那一頁。**什麼都不存**。

### 自己的索引：sokaglobal、daisakuikeda

這兩站沒有能用的站內搜尋（sokaglobal 的搜尋是第三方的 JavaScript 元件），所以要先把頁面抓下來才能比對關鍵字。

- **抓**：Cloudflare 的排程（Cron）每分鐘叫 Worker 一次，每次只做一件事：
  - 有 sitemap 到期（每天一次）：只讀那一份 sitemap，看哪些頁有改過。
  - 不然：挑最多 5 個到期的頁來抓，每頁之間等 1 秒。
- **存**：存在你自己帳號的 D1（Cloudflare 的 SQLite 資料庫）。存的是每篇的標題、章節、日期、出處、內文和原網址。腳註不存。
- **查**：`search` 只回標題、出處、約 160 字的摘要和原網址，一次最多 10 筆。
- **讀**：`read` 不讀 D1，每次都回官網現抓，所以引用的一定是官網當下的原文。長文章每段約 5,000 字，分段讀。

每日箴言兩站都有自己的 JSON 檔，直接讀 JSON，不一頁一頁抓。daisakuikeda 的主題箴言頁不在 sitemap 裡，是從主題列表頁找出來的，這類頁面每 7 天重新看一次。

## 搜尋怎麼比對

- 用 SQLite 的 FTS5 全文索引（trigram：每 3 個字切一段）。3 個字以上的關鍵字走索引；2 個字的關鍵字逐篇比對。
- 多個關鍵字用空白隔開，每個都要出現。
- daisakuikeda 有些文章同時放在兩個網址，內文完全一樣的只回一筆。
- 排序：標題有關鍵字的優先，再來是教材和池田先生的文章，再來是出現次數，最後是日期新的。
- 索引還沒建完時，結果會附上「索引建立中，還有 N 頁沒抓」，提醒 AI 查不到不代表網站上沒有。

## 對網站有禮貌

- 每秒最多一次請求。sokaglobal 的 robots.txt 給 AI 和搜尋引擎爬蟲的規定也是兩次請求至少間隔 1 秒。
- 用條件式請求：抓 sitemap 和頁面時帶上次的 ETag（網站給的版本標記），沒改過網站只回 304，不用重傳內容。sitemap 的 `lastmod` 沒變的頁不重抓。
- 不抓站內搜尋結果頁、首頁和工具頁。
- User-Agent 是 `sgi-sources/0.1 (self-hosted MCP server; personal study use)`，網站管理者看得出是誰。
- 發請求前先在 D1 記下「這頁我在抓了」。所以 Worker 中途被 Cloudflare 砍掉，或 D1 當天的寫入額度用完時，不會每分鐘重抓同一頁。
- 失敗的頁 10 分鐘後重試，每失敗一次等待加倍，最多等 7 天。404 的頁直接從索引移除。
- sitemap 突然少了一半以上，當作網站出問題，不刪舊頁。

## Cloudflare 免費方案夠不夠

| 限制 | 免費方案 | 這個專案 |
|---|---|---|
| 每次執行的 CPU | 約 10 毫秒 | 每次最多解析 5 頁；解析前先把 HTML 切到只剩內文，一頁約 0.2–0.5 毫秒 |
| 每次執行的對外請求 | 50 個 | 最多 5 個 |
| D1 每天寫入 | 10 萬列 | 第一次建索引約 2,100 頁，全文索引設成大頁面，每篇約寫幾列 |
| 第一次建完 | — | 約 7 小時（每分鐘 5 頁） |

之後每天只看 sitemap，只重抓有改過的頁。

## 網站改版的時候

每個網站的解析程式有版本號（`parserVersion`）。網站改版、解析程式跟著更新後，版本號加一，下次排程會把所有頁重新抓一次（不帶 ETag）。

網站改版但解析程式還沒更新時，找不到內文區塊的頁會變成 0 筆，查不到，直到解析程式更新。

## 各網站的坑

都在 server 裡處理掉了：

- **sgilibrary**：`p` 超過最後一頁會偷偷回第 1 頁，所以用頁面上的「目前頁」判斷，不靠「翻到空的才停」。御書搜尋結果是一頁一筆，同一篇會出現好幾次，會合併成一筆。內文頁的上一頁／下一頁寫在按鈕的 `onclick` 裡。
- **twsgi**：關鍵字欄位叫 `searchDate`。`page` 超過最後一頁會顯示最後一頁。找不到的文章會回一個標題空白的頁面，不是 404。
- **sokaglobal、daisakuikeda**：都是 S3 + CloudFront 的靜態檔，有 ETag。sitemap 的 `lastmod` 不是發表日，只拿來判斷要不要重抓；sokaglobal 的 `lastmod` 只有日期，同一天改第二次要等下次改版才會發現。daisakuikeda 的 `main/…` 和 `sub/resources/works/essays/…` 有一模一樣的文章。

## 程式在哪

| 檔案 | 做什麼 |
|---|---|
| `src/index.ts` | Worker 入口：OAuth 設定、檢查鑰匙或通行證、接 MCP 請求、跑排程 |
| `src/authorize.ts` | OAuth 授權頁：輸入鑰匙才發通行證 |
| `src/server.ts` | MCP server 的工具說明；使用規則從 `guide/rules.md` 讀進來 |
| `src/skills.ts` | 把 `guide/workflows.md` 的四段做事步驟做成 MCP skill（`skills/list`、`skills/get`，檔案走 `resources/read`） |
| `src/inputs.ts` | 三個工具的參數規格，MCP server 和 skill 版的小程式共用 |
| `src/tools.ts` | `search`、`read`、`define` |
| `src/http.ts` | 對外請求：網站白名單、逾時、ETag |
| `src/crawler.ts` | 排程：讀 sitemap、挑頁、抓頁、重試 |
| `src/db.ts` | D1 的資料表、寫入、搜尋 |
| `src/sources/*.ts` | 每個網站的解析程式 |
| `src/cli.ts`、`src/cli-main.ts` | skill 版的小程式：`search`、`read`、`define`、`index`、`status` |
| `src/sqlite-db.ts` | 讓 Node 內建的 SQLite 用起來像 D1，skill 版的本機索引和測試都用它 |
| `guide/` | 使用規則和做事步驟，MCP 版（instructions 和 skill）和 skill 版共用 |
| `skill/sgi/` | skill 版：`SKILL.md` 加上打包好的 `sgi.mjs`（`npm run build:skill` 產生）；`setup/SKILL.md` 是建本機索引的 `/sgi:setup` |
