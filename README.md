# sgi-mcp

讓 AI 只從創價學會官方網站查資料的 MCP server。接上 Claude 之後，AI 會用這裡的工具查御書、法華經、佛教哲學大辭典、池田先生的著作與指導，以及台灣創價學會的文章，並附上原文連結。

目的：避免 AI 查到其他宗派或偏頗的解釋，也避免它憑記憶亂編引文。

**不會寫程式也能裝**：看[安裝說明](docs/install.md)，點按鈕部署、設一把鑰匙、接到 Claude，大約 15 分鐘，全部免費。

**用 Claude Code 或 Codex 的人**也可以裝 [skill 版](docs/skill.md)，不用架 Worker。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cades/sgi-mcp)

## 查得到什麼

| 來源 | 內容 | 出處類別 |
|---|---|---|
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 御書（文言文＋白話文）、法華經並開結（原文＋語體文） | 原典 |
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 佛教哲學大辭典 | 辭典 |
| [www.sokaglobal.org/cht](https://www.sokaglobal.org/cht/) | 《創造幸福與和平的智慧》、《世界廣布新時代教學基礎》、《新人間革命》第 30 卷、教學教材、佛法概念、每日箴言、體驗、新聞 | 官方指導 |
| [www.daisakuikeda.org/cht](https://www.daisakuikeda.org/cht/) | 池田先生的散文、演講、和平倡言、箴言、生平 | 官方指導 |
| [www.twsgi.org.tw](https://www.twsgi.org.tw) | 每週箴言、新聞、體驗、佛法教學 | 台灣學會消息 |

sgilibrary 和 twsgi 每次都是即時去網站查，不存任何內容。

sokaglobal 和 daisakuikeda 沒有能用的站內搜尋，所以你自己的 Worker 會照 sitemap 把頁面抓下來，存在**你自己帳號的 D1 資料庫**，只拿來比對關鍵字。`search` 只回摘要和原網址，`read` 每次都回官網現抓。第一次部署後約 7 小時建完索引，建完之前查詢結果會提醒「索引建立中」。細節在[運作原理](docs/how-it-works.md)。

- **不用等索引**：把這兩站任何一篇文章的網址貼給 Claude，請它讀，`read` 會當場去官網抓，索引建好之前也能用。
- **《新人間革命》只有第 30 卷**：sokaglobal 的中文版只放了第 30 卷（約 50 頁），不是全套，所以也只查得到第 30 卷。

## 工具

| 工具 | 做什麼 |
|---|---|
| `search(query, sources?, page?)` | 關鍵字查詢。御書會同時查篇名、文言文、白話文，同一篇的多頁合併成一筆。只回標題、出處、摘要和 `refs` |
| `read(ref, part?)` | 讀一頁御書、一頁法華經，或一篇文章（台灣學會、創價學會全球網、池田大作官方網站）。`ref` 用 `search` 給的，或直接貼這些網站的內文頁網址 |
| `define(term, page?)` | 查佛教哲學大辭典 |

使用規則寫在 [`guide/rules.md`](guide/rules.md)，MCP server 的 `instructions` 就是這份，接上就會自動帶給 AI：只根據查到的內容回答、每段附原文連結、查不到就說查不到、不要拿記憶補。查證引文、準備御書研讀這類做事步驟寫在 [`guide/workflows.md`](guide/workflows.md)。

## Skill（Claude Code 的指令）

server 也用 MCP 的 [Skills 擴充](https://modelcontextprotocol.io/seps/2640-skills-extension) 提供四個 skill。內容就是 [`guide/workflows.md`](guide/workflows.md) 的做事步驟：

| skill | 做什麼 |
|---|---|
| `verify-quote` | 查證一段話是不是出自御書或池田先生，找出原文和出處 |
| `gosho-study` | 準備一篇御書的研讀 |
| `explain-term` | 解釋一個佛法名詞 |
| `ikeda-guidance` | 找池田先生對某個主題的指導 |

Claude Code 會把它們列成指令：`/<你幫這個 server 取的名字>:verify-quote`。例如用 `claude mcp add` 時取名 `sgi`，就是 `/sgi:verify-quote`；從 claude.ai 加的 connector 會變成 `/claude_ai_<connector 名稱>:verify-quote`。可以自己打，也可以讓 Claude 自己挑來用。

Claude Desktop app 不支援 connector 帶來的 skill；claude.ai 網頁和手機的一般對話有沒有支援，官方還沒寫清楚（2026-12）。沒有 skill 的地方照樣能用三個工具，使用規則也照樣會帶到。

## 授權與版權

- **程式碼**：[MIT 授權](LICENSE)。
- **網站內容**：版權屬於創價學會和各網站的權利人，不在 MIT 範圍內。這個 repo 不含任何網站內容。
- **只供個人學習**：每個人用自己的帳號架、一定要設鑰匙、不對外提供全文、不做全部下載。

這不是官方專案。詳細的使用範圍、各網站條款，以及這個專案怎麼配合條款，寫在 [COPYRIGHT.md](COPYRIGHT.md)。

## 使用風險

- **不是官方工具**：回答不代表創價學會的立場。信仰和教學上的問題，以學會的指導為準。
- **AI 還是可能出錯**：可能讀錯、摘錯、解釋錯。引用之前點原文連結核對，以官網原文為準。
- **查不到不代表沒有**：官網改版時，某些來源可能暫時查不到或解析錯。
- **你的帳號你負責**：Worker 架在你自己的 Cloudflare 帳號上。費用、鑰匙保管、遵守各網站的條款，都由你自己負責。免費方案就夠用，付費方案會照用量計費。
- **不提供保證**：程式依 [MIT 授權](LICENSE)「按現狀」提供，作者不負任何保證或責任。

## 不想架 Worker：skill 版

用 Claude Code 或 Codex 的話，可以不架 Worker，改裝 skill：AI 照說明書跑一個小程式去查同樣的官方網站，結果跟 MCP 版一樣。Claude Code：

```
/plugin install sgi --marketplace cades/sgi-mcp
```

想搜尋創價學會全球網和池田大作官方網站，裝好後打 `/sgi:setup` 建本機索引（第一次約 35 分鐘）。

Codex 和其他工具的裝法、本機索引、跟 MCP 版的差別（例如「只查官方網站」要靠 AI 自己遵守），看 [skill 版說明](docs/skill.md)。claude.ai 網頁、桌面 App 和手機只能用 MCP 版。

## 自己架在 Cloudflare

最簡單的是點上面的 Deploy to Cloudflare 按鈕，照[安裝說明](docs/install.md)做。

用指令部署：需要 Node.js 24 以上、免費的 Cloudflare 帳號。

```sh
git clone https://github.com/cades/sgi-mcp.git
cd sgi-mcp
npm install
npx cf auth login                                            # 登入 Cloudflare
npx cf deploy                                                # 部署，最後印出 https://sgi-mcp.<你的子網域>.workers.dev
printf 'MCP_KEY=%s\n' "$(openssl rand -hex 24)" > .dev.vars   # 產生一把鑰匙（.dev.vars 不會被 commit）
npx cf workers secrets update MCP_KEY --worker sgi-mcp --type secret_text \
  --text "$(sed -n 's/^MCP_KEY=//p' .dev.vars)"             # 把鑰匙設到 Worker
sed -n 's/^MCP_KEY=//p' .dev.vars                            # 印出鑰匙，等一下接 Claude 要用
```

部署會自動建 D1 資料庫、OAuth 用的 KV 和每分鐘的排程。新的排程要等幾分鐘到 15 分鐘才會開始跑。設鑰匙之前，所有請求都會被拒絕。

接到 Claude：Settings → Connectors → Add custom connector

- 網址：`https://sgi-mcp.<你的子網域>.workers.dev/mcp`
- 驗證方式選 API key，送出方式選 `Authorization: Bearer`，貼上鑰匙。

在網頁加好之後，手機 App 也能用。Claude Code 和 Claude Desktop 可以用下一節的 `claude mcp add`，網址換成 Worker 的網址。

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

**ChatGPT 網頁版**用 OAuth 接：新增自訂 MCP server，網址填 `https://sgi-mcp.<你的子網域>.workers.dev/mcp`，驗證方式選 OAuth。跳出授權頁時貼上鑰匙、按「允許」。步驟見[安裝說明](docs/install.md#用-chatgpt-的人)。OpenAI 說明頁目前只列 Business、Enterprise、Edu 方案可以加自訂 MCP server（[來源](https://help.openai.com/en/articles/12584461-developer-mode-and-mcp-apps-in-chatgpt)，2026-12 查），先看自己的 ChatGPT 有沒有這個選項。

### 兩種驗證方式

- **直接帶鑰匙**：`Authorization: Bearer <你的鑰匙>`。Claude Code、Codex CLI、claude.ai 的 API key 選項用這種。
- **OAuth**：AI 打開你的 Worker 的 `/authorize` 頁，你在那裡輸入鑰匙，Worker 另外發一張有期限的通行證給 AI，鑰匙本身不會交給 AI。ChatGPT 只能用這種；claude.ai 的 connector 也支援。通行證存在你自己帳號的 KV，連線每個月至少用一次就不用重新授權。

兩種都要先在 Worker 設好鑰匙。沒設鑰匙時，授權頁和 `/mcp` 都會拒絕。換了鑰匙之後，用舊鑰匙授權的 OAuth 連線全部失效，要重新授權。

## 用的時候

- 在那個對話裡**關掉 Claude 的網路搜尋**。程式沒辦法替你關；開著的話，AI 可能還是會去查其他網站。
- 可以直接問：「御書裡怎麼說『一念三千』？附原文連結。」
- 也可以直接貼官網文章的網址：「讀這篇 https://www.sokaglobal.org/cht/… 整理重點」。
- 用 Claude Code 的話，可以打 `/sgi:verify-quote 「…」` 查證一段引文（`sgi` 換成你幫 server 取的名字）。

## 開發

```sh
npm test              # 單元測試，也檢查 skill/sgi 的打包檔有沒有過期
npm run build         # 型別檢查＋打包 Worker
npm run build:skill   # 打包 skill 版的 skill/sgi/sgi.mjs，複製 guide/ 的規則
```

測試用的 HTML 放在 `test/fixtures/`，是照網站結構手寫、內文換成假字的版本。真實網頁有版權，不要放進 repo。如果本機有 `research/fixtures/`（已在 `.gitignore`），`test/real-pages.test.ts` 會順便用真實網頁再測一次，沒有就跳過。

程式架構、排程怎麼抓、搜尋怎麼比對、各網站的坑，寫在[運作原理](docs/how-it-works.md)。
