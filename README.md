# sgi-mcp

讓 AI 只從創價學會官方網站查資料的 MCP server。接上 Claude 之後，AI 會用這裡的工具查御書、法華經、佛教哲學大辭典、池田先生的著作與指導，以及台灣創價學會的文章，並附上原文連結。

目的：避免 AI 查到其他宗派或偏頗的解釋，也避免它憑記憶亂編引文。

## 查得到什麼

| 來源 | 內容 | 出處類別 |
|---|---|---|
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 御書（文言文＋白話文）、法華經並開結（原文＋語體文） | 原典 |
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 佛教哲學大辭典 | 辭典 |
| [www.sokaglobal.org/cht](https://www.sokaglobal.org/cht/) | 《創造幸福與和平的智慧》、教學教材、佛法概念、每日箴言、體驗、新聞 | 官方指導 |
| [www.daisakuikeda.org/cht](https://www.daisakuikeda.org/cht/) | 池田先生的散文、演講、和平倡言、箴言、生平 | 官方指導 |
| [www.twsgi.org.tw](https://www.twsgi.org.tw) | 每週箴言、新聞、體驗、佛法教學 | 台灣學會消息 |

sgilibrary 和 twsgi 每次都是即時去網站查，不存任何內容。

sokaglobal 和 daisakuikeda 沒有能用的站內搜尋，所以你自己的 Worker 會照 sitemap 把頁面抓下來，存在**你自己帳號的 D1 資料庫**，只拿來比對關鍵字。`search` 只回摘要和原網址，`read` 每次都回官網現抓。第一次部署後約 7 小時建完索引，建完之前查詢結果會提醒「索引建立中」。細節在[運作原理](docs/how-it-works.md)。

## 工具

| 工具 | 做什麼 |
|---|---|
| `search(query, sources?, page?)` | 關鍵字查詢。御書會同時查篇名、文言文、白話文，同一篇的多頁合併成一筆。只回標題、出處、摘要和 `refs` |
| `read(ref, part?)` | 讀一頁御書、一頁法華經，或一篇文章（台灣學會、創價學會全球網、池田大作官方網站）。`ref` 用 `search` 給的，或直接貼這些網站的內文頁網址 |
| `define(term, page?)` | 查佛教哲學大辭典 |

使用規則寫在 MCP server 的 `instructions` 裡，接上就會自動帶給 AI：只根據查到的內容回答、每段附原文連結、查不到就說查不到、不要拿記憶補。

## 授權與版權

- **程式碼**：[MIT 授權](LICENSE)。
- **網站內容**：版權屬於創價學會和各網站的權利人，不在 MIT 範圍內。這個 repo 不含任何網站內容。
- **只供個人學習**：每個人用自己的帳號架、一定要設鑰匙、不對外提供全文、不做全部下載。

這不是官方專案。詳細的使用範圍、各網站條款，以及這個專案怎麼配合條款，寫在 [COPYRIGHT.md](COPYRIGHT.md)。

## 自己架在 Cloudflare

需要：Node.js 24 以上、免費的 Cloudflare 帳號。

```sh
git clone https://github.com/cades/sgi-mcp.git
cd sgi-mcp
npm install
npx cf auth login                                         # 登入 Cloudflare
printf 'MCP_KEY=%s\n' "$(openssl rand -hex 24)" > .dev.vars # 產生一把鑰匙（.dev.vars 不會被 commit）
npx cf deploy --secrets-file .dev.vars                    # 部署，鑰匙一起送上去
sed -n 's/^MCP_KEY=//p' .dev.vars                         # 印出鑰匙，等一下接 Claude 要用
```

部署會自動建 D1 資料庫和每分鐘的排程，最後印出 `https://sgi-mcp.<你的子網域>.workers.dev`。鑰匙一定要跟第一次部署一起送；沒有鑰匙，Cloudflare 會拒絕部署。

接到 Claude：Settings → Connectors → Add custom connector

- 網址：`https://sgi-mcp.<你的子網域>.workers.dev/mcp`
- 登入方式選 No sign-in，在 Request headers 區塊選 `Authorization: Bearer`，貼上鑰匙（`Bearer` 前綴 Claude 會自己加）

Request headers 目前是 beta，不是每個帳號都看得到。看不到的話，claude.ai 和手機暫時接不上，可以改用 Claude Code 或 Claude Desktop（見下一節的 `claude mcp add`，網址換成 Worker 的網址）。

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

## 用的時候

- 在那個對話裡**關掉 Claude 的網路搜尋**。程式沒辦法替你關；開著的話，AI 可能還是會去查其他網站。
- 可以直接問：「御書裡怎麼說『一念三千』？附原文連結。」

## 開發

```sh
npm test        # 單元測試
npm run build   # 型別檢查＋打包
```

測試用的 HTML 放在 `test/fixtures/`，是照網站結構手寫、內文換成假字的版本。真實網頁有版權，不要放進 repo。如果本機有 `research/fixtures/`（已在 `.gitignore`），`test/real-pages.test.ts` 會順便用真實網頁再測一次，沒有就跳過。

程式架構、排程怎麼抓、搜尋怎麼比對、各網站的坑，寫在[運作原理](docs/how-it-works.md)。
