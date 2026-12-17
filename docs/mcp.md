# MCP 版：工具、指令、部署、接到其他 AI

給會用終端機的人。不會寫程式的話，照[安裝說明](install.md)點按鈕部署就好。不想架 Worker 的話，看 [skill 版](skill.md)。

## 工具

| 工具 | 做什麼 |
|---|---|
| `search(query, sources?, page?)` | 關鍵字查詢。御書會同時查篇名、文言文、白話文，同一篇的多頁合併成一筆。只回標題、出處、摘要和 `refs` |
| `read(ref, part?)` | 讀一頁御書、一頁法華經，或一篇文章（台灣學會、創價學會全球網、池田大作官方網站）。`ref` 用 `search` 給的，或直接貼這些網站的內文頁網址 |
| `define(term, page?)` | 查佛教哲學大辭典 |

使用規則寫在 [`guide/rules.md`](../guide/rules.md)，MCP server 的 `instructions` 就是這份，接上就會自動帶給 AI：只根據查到的內容回答、每段附原文連結、查不到就說查不到、不要拿記憶補。查證引文、準備御書研讀這類做事步驟寫在 [`guide/workflows.md`](../guide/workflows.md)。

## 四個指令（Claude Code）

server 也用 MCP 的 [Skills 擴充](https://modelcontextprotocol.io/seps/2640-skills-extension) 提供四個指令。內容就是 [`guide/workflows.md`](../guide/workflows.md) 的做事步驟：

| 指令 | 做什麼 |
|---|---|
| `verify-quote` | 查證一段話是不是出自御書或池田先生，找出原文和出處 |
| `gosho-study` | 準備一篇御書的研讀 |
| `explain-term` | 解釋一個佛法名詞 |
| `ikeda-guidance` | 找池田先生對某個主題的指導 |

在 Claude Code 裡打 `/<你幫這個 server 取的名字>:verify-quote`。例如用 `claude mcp add` 時取名 `sgi`，就是 `/sgi:verify-quote`；從 claude.ai 加的 connector 會變成 `/claude_ai_<connector 名稱>:verify-quote`。可以自己打，也可以讓 Claude 自己挑來用。

這四個指令在 MCP 的規格裡叫 skill，接上 server 就有，不用另外裝。它們跟不用架 Worker 的 [skill 版](skill.md)是兩回事。

Claude Desktop app 不支援 connector 帶來的 skill；claude.ai 網頁和手機的一般對話有沒有支援，官方還沒寫清楚（2026-12）。沒有這四個指令的地方照樣能用三個工具，使用規則也照樣會帶到。

## 用指令部署到 Cloudflare

需要 Node.js 24 以上、免費的 Cloudflare 帳號。

```sh
git clone https://github.com/cades/sgi-sources.git
cd sgi-sources
npm install
npx cf auth login                                            # 登入 Cloudflare
npx cf deploy                                                # 部署，最後印出 https://sgi-mcp.<你的子網域>.workers.dev
printf 'MCP_KEY=%s\n' "$(openssl rand -hex 24)" > .dev.vars   # 產生一把鑰匙（.dev.vars 不會被 commit）
npx cf workers secrets update MCP_KEY --worker sgi-mcp --type secret_text \
  --text "$(sed -n 's/^MCP_KEY=//p' .dev.vars)"             # 把鑰匙設到 Worker
sed -n 's/^MCP_KEY=//p' .dev.vars                            # 印出鑰匙，等一下接 Claude 要用
```

repo 叫 `sgi-sources`，裡面的 Worker 叫 `sgi-mcp`，因為它就是這個專案的 MCP server。已經部署過的人不要改 Worker 的名字（在 `cloudflare.config.ts`）：改了再部署會變成一台新的 Worker，網址、鑰匙、索引都要重來。

部署會自動建 D1 資料庫、OAuth 用的 KV 和每分鐘的排程。新的排程要等幾分鐘到 15 分鐘才會開始跑。設鑰匙之前，所有請求都會被拒絕。

接到 Claude：Settings → Connectors → Add custom connector

- 網址：`https://sgi-mcp.<你的子網域>.workers.dev/mcp`
- 驗證方式選 API key，送出方式選 `Authorization: Bearer`，貼上鑰匙。

在網頁加好之後，手機 App 也能用。Claude Code 和 Claude Desktop 可以用下一節的 `claude mcp add`，網址換成 Worker 的網址。

### 更新到新版

在當初 `git clone` 的資料夾裡：

```sh
git pull
npm install
npx cf deploy
```

網址、鑰匙、D1 裡的索引、OAuth 連線都會留著。用 Deploy to Cloudflare 按鈕裝的人，照[安裝說明](install.md#更新到新版)做。

## 在自己電腦上跑

```sh
npm install
printf 'MCP_KEY=%s\n' "$(openssl rand -hex 24)" > .dev.vars
npm run dev -- --port 8799
```

Claude Code：

```sh
claude mcp add --transport http sgi http://localhost:8799/mcp \
  --header "Authorization: Bearer $(sed -n 's/^MCP_KEY=//p' .dev.vars)"
```

## 接到其他 AI

**Codex CLI**（OpenAI 的程式助理）可以接。鑰匙放在環境變數 `SGI_MCP_KEY`，Codex 會用 `Authorization: Bearer` 送出：

```sh
codex mcp add sgi --url https://sgi-mcp.<你的子網域>.workers.dev/mcp --bearer-token-env-var SGI_MCP_KEY
echo 'export SGI_MCP_KEY=<你的鑰匙>' >> ~/.zshrc   # 開新的終端機視窗才會生效
```

**ChatGPT 網頁版**用 OAuth 接：新增自訂 MCP server，網址填 `https://sgi-mcp.<你的子網域>.workers.dev/mcp`，驗證方式選 OAuth。跳出授權頁時貼上鑰匙、按「允許」。步驟見[安裝說明](install.md#用-chatgpt-的人)。OpenAI 說明頁目前只列 Business、Enterprise、Edu 方案可以加自訂 MCP server（[來源](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)，2026-12 查），先看自己的 ChatGPT 有沒有這個選項。

## 兩種驗證方式

- **直接帶鑰匙**：`Authorization: Bearer <你的鑰匙>`。Claude Code、Codex CLI、claude.ai 的 API key 選項用這種。
- **OAuth**：AI 打開你的 Worker 的 `/authorize` 頁，你在那裡輸入鑰匙，Worker 另外發一張有期限的通行證給 AI，鑰匙本身不會交給 AI。ChatGPT 只能用這種；claude.ai 的 connector 也支援。通行證存在你自己帳號的 KV，連線每 90 天至少用一次就不用重新授權。

兩種都要先在 Worker 設好鑰匙。沒設鑰匙時，授權頁和 `/mcp` 都會拒絕。換了鑰匙之後，用舊鑰匙授權的 OAuth 連線全部失效，要重新授權。
