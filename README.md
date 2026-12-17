# sgi-sources

讓 AI 只從創價學會官方網站查資料：御書、法華經、佛教哲學大辭典、池田先生的著作與指導，以及台灣創價學會的文章。回答會附上原文連結。

目的：避免 AI 查到其他宗派或偏頗的解釋，也避免它憑記憶亂編引文。

## 先選一種裝法

兩種查的是同樣的官方網站，選一種就好。

| | MCP 版 | skill 版 |
|---|---|---|
| 能在哪裡用 | claude.ai 網頁、桌面 App、手機、Claude Code、Codex、ChatGPT（看方案） | Claude Code、Codex，和其他能跑 `node` 的 AI 程式助理 |
| 要準備 | 免費的 Cloudflare 帳號，架一台自己的 server（Worker），設一把鑰匙 | [Node.js](https://nodejs.org) 22 以上 |
| 只查官方網站 | 工具只連得到官方網站；再把 AI 的網路搜尋關掉，它就沒有別的路 | 靠 AI 遵守說明書，程式擋不住它用別的工具上網 |

### MCP 版

不會寫程式也能裝，大約 15 分鐘，全部免費。照[安裝說明](docs/install.md)做：點下面的按鈕部署、設一把鑰匙、接到 Claude 或 ChatGPT。

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cades/sgi-sources)

想用指令部署、在自己電腦上跑，或接 Codex，看 [MCP 版說明](docs/mcp.md)。

### skill 版

不用架 Worker，也不用鑰匙。在 Claude Code 裡輸入：

```
/plugin install sgi --marketplace cades/sgi-sources
```

想搜尋創價學會全球網和池田大作官方網站，裝好後打 `/sgi:setup` 建本機索引（第一次約 35 分鐘）。

Codex 和其他工具的裝法、本機索引、限制，看 [skill 版說明](docs/skill.md)。

## 查得到什麼

| 來源 | 內容 | 出處類別 |
|---|---|---|
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 御書（文言文＋白話文）、法華經並開結（原文＋語體文） | 原典 |
| [cht.sgilibrary.org](https://cht.sgilibrary.org) | 佛教哲學大辭典 | 辭典 |
| [www.sokaglobal.org/cht](https://www.sokaglobal.org/cht/) | 《創造幸福與和平的智慧》、《世界廣布新時代教學基礎》、《新人間革命》第 30 卷、教學教材、佛法概念、每日箴言、體驗、新聞 | 官方指導 |
| [www.daisakuikeda.org/cht](https://www.daisakuikeda.org/cht/) | 池田先生的散文、演講、和平倡言、箴言、生平 | 官方指導 |
| [www.twsgi.org.tw](https://www.twsgi.org.tw) | 每週箴言、新聞、體驗、佛法教學 | 台灣學會消息 |

sgilibrary 和 twsgi 每次都是即時去網站查，不存任何內容。

sokaglobal 和 daisakuikeda 沒有能用的站內搜尋，要先把頁面抓下來建索引，才能用關鍵字查。索引只存在你自己那裡，只拿來比對關鍵字；讀文章時每次都回官網現抓。

- **MCP 版**：部署後 Worker 自動建，約 7 小時，存在你自己帳號的 D1 資料庫。
- **skill 版**：打 `/sgi:setup` 才會建，約 35 分鐘，存在你自己的電腦。沒建的話，AI 會用網路搜尋限定這兩個網站找網址，再讀原文。

建到一半時，查詢結果會提醒「索引建立中」。細節在[運作原理](docs/how-it-works.md)。

要知道的兩件事：

- **不用等索引**：把這兩站任何一篇文章的網址貼給 AI，請它讀，它會當場去官網抓，索引建好之前也能用。
- **《新人間革命》只有第 30 卷**：sokaglobal 的中文版只放了第 30 卷（約 50 頁），不是全套，所以也只查得到第 30 卷。

## 用的時候

- 用 MCP 版時，在那個對話裡**關掉 AI 的網路搜尋**。程式沒辦法替你關；開著的話，AI 可能還是會去查其他網站。
- 可以直接問：「御書裡怎麼說『一念三千』？附原文連結。」
- 也可以直接貼官網文章的網址：「讀這篇 https://www.sokaglobal.org/cht/… 整理重點」。
- 在 Claude Code 裡，MCP 版可以打 `/sgi:verify-quote 「…」` 查證一段引文（`sgi` 換成你幫 server 取的名字），一共有[四個指令](docs/mcp.md#四個指令claude-code)；skill 版打 `/sgi:sgi 開目抄的重點`。

## 授權與版權

- **程式碼**：[MIT 授權](LICENSE)。
- **網站內容**：版權屬於創價學會和各網站的權利人，不在 MIT 範圍內。這個 repo 不含任何網站內容。
- **只供個人學習**：不對外提供全文、不做全部下載。MCP 版要每個人用自己的帳號架，一定要設鑰匙。

這不是官方專案。詳細的使用範圍、各網站條款，以及這個專案怎麼配合條款，寫在 [COPYRIGHT.md](COPYRIGHT.md)。

## 使用風險

- **不是官方工具**：回答不代表創價學會的立場。信仰和教學上的問題，以學會的指導為準。
- **AI 還是可能出錯**：可能讀錯、摘錯、解釋錯。引用之前點原文連結核對，以官網原文為準。
- **查不到不代表沒有**：池田先生的著作很多沒有全文放上網，例如《新人間革命》這裡只有第 30 卷。查不到一段話，不能說它不是池田先生說的，要對照紙本。官網改版時，某些來源也可能暫時查不到或解析錯。
- **你的帳號你負責**：MCP 版的 Worker 架在你自己的 Cloudflare 帳號上。費用、鑰匙保管、遵守各網站的條款，都由你自己負責。免費方案就夠用，付費方案會照用量計費。
- **不提供保證**：程式依 [MIT 授權](LICENSE)「按現狀」提供，作者不負任何保證或責任。

## 更多說明

| 文件 | 給誰看 |
|---|---|
| [安裝說明](docs/install.md) | 不會寫程式，想裝或更新 MCP 版 |
| [MCP 版說明](docs/mcp.md) | 想看工具和指令、用指令部署、接其他 AI |
| [skill 版說明](docs/skill.md) | 用 Claude Code、Codex，不想架 Worker |
| [運作原理](docs/how-it-works.md) | 想知道程式怎麼跑，或要改程式 |
| [版權與使用範圍](COPYRIGHT.md) | 想知道各網站的條款，和這個專案怎麼配合 |

## 開發

```sh
npm test              # 單元測試，也檢查 skill/sgi 的打包檔有沒有過期
npm run build         # 型別檢查＋打包 Worker
npm run build:skill   # 打包 skill 版的 skill/sgi/sgi.mjs，複製 guide/ 的規則
```

測試用的 HTML 放在 `test/fixtures/`，是照網站結構手寫、內文換成假字的版本。真實網頁有版權，不要放進 repo。如果本機有 `research/fixtures/`（已在 `.gitignore`），`test/real-pages.test.ts` 會順便用真實網頁再測一次，沒有就跳過。

程式架構、排程怎麼抓、搜尋怎麼比對、各網站的坑，寫在[運作原理](docs/how-it-works.md)。
