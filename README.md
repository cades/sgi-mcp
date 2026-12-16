# sgi-mcp

讓 AI 只從創價學會官方網站查資料的 MCP server。接上 Claude 之後，AI 會用這裡的工具查御書、法華經、佛教哲學大辭典和台灣創價學會的文章，並附上原文連結。

目的：避免 AI 查到其他宗派或偏頗的解釋，也避免它憑記憶亂編引文。

## 查得到什麼

| 來源 | 內容 | 出處類別 |
|---|---|---|
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 御書（文言文＋白話文）、法華經並開結（原文＋語體文） | 原典 |
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 佛教哲學大辭典 | 辭典 |
| [www.twsgi.org.tw](https://www.twsgi.org.tw) | 每週箴言、新聞、體驗、佛法教學 | 台灣學會消息 |

每次都是即時去網站查，不存任何內容。

## 工具

| 工具 | 做什麼 |
|---|---|
| `search(query, sources?, page?)` | 關鍵字查詢。御書會同時查篇名、文言文、白話文，同一篇的多頁合併成一筆。只回標題、出處、摘要和 `refs` |
| `read(ref, part?)` | 讀一頁御書、一頁法華經，或一篇台灣學會文章。`ref` 用 `search` 給的，或直接貼這些網站的內文頁網址 |
| `define(term, page?)` | 查佛教哲學大辭典 |

使用規則寫在 MCP server 的 `instructions` 裡，接上就會自動帶給 AI：只根據查到的內容回答、每段附原文連結、查不到就說查不到、不要拿記憶補。

## 版權與使用範圍

- 程式碼是 MIT 授權。
- 網站內容的版權屬於創價學會。這個工具只供**個人學習**使用。
- 所以這個專案**不提供共用網址**，每個人用自己的 Cloudflare 帳號或自己的電腦架。架好的網址一定要設鑰匙，沒有鑰匙的請求一律拒絕，避免變成公開的轉發站。
- 不做「全部下載」的功能：每次查詢每個來源最多回約 10 筆。

## 自己架在 Cloudflare

需要：Node.js 24 以上、免費的 Cloudflare 帳號。

```sh
git clone <這個 repo 的網址> sgi-mcp
cd sgi-mcp
npm install
npx cf auth login                     # 登入 Cloudflare
npx cf deploy                         # 部署，最後會印出 https://sgi-mcp.<你的子網域>.workers.dev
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

- sgilibrary：`p` 超過最後一頁會偷偷回第 1 頁，所以用頁面上的「目前頁」判斷，不靠「翻到空的才停」。御書搜尋結果是一頁一筆，同一篇會出現好幾次。內文頁的上一頁／下一頁寫在按鈕的 `onclick` 裡。
- twsgi：關鍵字欄位叫 `searchDate`。`page` 超過最後一頁會顯示最後一頁。找不到的文章會回一個標題空白的頁面，不是 404。
