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

sokaglobal 和 daisakuikeda 沒有能用的站內搜尋，所以你自己的 Worker 會照 sitemap 把頁面抓下來，存在**你自己帳號的 D1 資料庫**，只拿來比對關鍵字：

- `search` 只回標題、出處、一小段摘要和原網址。
- `read` 每次都回官網現抓，引用的永遠是官網當下的原文。
- 沒有匯出功能，也不提供事先建好的索引。
- 第一次部署後，排程每分鐘抓幾頁、每頁間隔 1 秒，兩站約 2,100 頁，免費方案大約 7 小時抓完。之後每天看一次 sitemap，只重抓有改過的頁。抓完之前，查詢結果會提醒「索引建立中」。

## 工具

| 工具 | 做什麼 |
|---|---|
| `search(query, sources?, page?)` | 關鍵字查詢。御書會同時查篇名、文言文、白話文，同一篇的多頁合併成一筆。只回標題、出處、摘要和 `refs` |
| `read(ref, part?)` | 讀一頁御書、一頁法華經，或一篇文章（台灣學會、創價學會全球網、池田大作官方網站）。`ref` 用 `search` 給的，或直接貼這些網站的內文頁網址 |
| `define(term, page?)` | 查佛教哲學大辭典 |

使用規則寫在 MCP server 的 `instructions` 裡，接上就會自動帶給 AI：只根據查到的內容回答、每段附原文連結、查不到就說查不到、不要拿記憶補。

## 版權與使用範圍

- 程式碼是 MIT 授權。
- 網站內容的版權屬於創價學會。這個工具只供**個人學習**使用。
- 所以這個專案**不提供共用網址**，每個人用自己的 Cloudflare 帳號或自己的電腦架。架好的網址一定要設鑰匙，沒有鑰匙的請求一律拒絕，避免變成公開的轉發站。
- 不做「全部下載」的功能：每次查詢每個來源最多回約 10 筆（御書是篇名、文言、白話各 10 筆合併）。
- sokaglobal 和 daisakuikeda 的使用條款允許「個人、非商業」下載和複製，禁止再分配、彙編。所以索引只存在你自己的帳號、鎖鑰匙、只拿來比對，不對外提供全文。

## 自己架在 Cloudflare

需要：Node.js 24 以上、免費的 Cloudflare 帳號。

```sh
git clone <這個 repo 的網址> sgi-mcp
cd sgi-mcp
npm install
npx cf auth login                     # 登入 Cloudflare
npx cf deploy                         # 部署（會自動建 D1 資料庫和每分鐘的排程），最後會印出 https://sgi-mcp.<你的子網域>.workers.dev
openssl rand -hex 24                  # 產生一把鑰匙，先複製起來
npx cf workers secrets update MCP_KEY # 把剛才的鑰匙貼進去
```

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

各網站的坑（都在 server 裡處理掉了）：

- sokaglobal、daisakuikeda：都是 S3 + CloudFront 的靜態檔，有 ETag，帶 `If-None-Match` 會回 304。sitemap 的 `lastmod` 不是發表日，只拿來判斷要不要重抓。每日箴言直接讀網站自己的 JSON，不一頁一頁抓。daisakuikeda 的 `main/…` 和 `sub/resources/works/essays/…` 有一模一樣的文章，查詢時用內文 hash 合併成一筆；主題箴言頁不在 sitemap 裡，要從主題列表頁找。
- 免費 Worker 每次執行只有約 10 毫秒 CPU、50 個對外請求，所以每次排程最多抓 5 頁，解析前先把 HTML 切到只剩內文區塊。

- sgilibrary：`p` 超過最後一頁會偷偷回第 1 頁，所以用頁面上的「目前頁」判斷，不靠「翻到空的才停」。御書搜尋結果是一頁一筆，同一篇會出現好幾次。內文頁的上一頁／下一頁寫在按鈕的 `onclick` 裡。
- twsgi：關鍵字欄位叫 `searchDate`。`page` 超過最後一頁會顯示最後一頁。找不到的文章會回一個標題空白的頁面，不是 404。
