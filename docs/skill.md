# Skill 版：不用架 Worker

給用 Claude Code 或 Codex 的人。裝一個 skill 資料夾就能用，不用 Cloudflare、不用鑰匙。

skill 資料夾在 [`skill/sgi`](../skill/sgi)：`SKILL.md` 是給 AI 的說明書，`sgi.mjs` 是查資料的小程式，`rules.md`、`workflows.md` 是使用規則和做事步驟（跟 MCP 版用同一份），`setup/SKILL.md` 是建本機索引的 `/sgi:setup` 指令。

## 跟 MCP 版比

| | MCP 版 | skill 版 |
|---|---|---|
| 能在哪裡用 | claude.ai 網頁、桌面 App、手機、Claude Code、Codex、ChatGPT | Claude Code、Codex，和其他能跑 `node` 的 AI 程式助理 |
| 要準備 | Cloudflare 帳號、部署、鑰匙 | [Node.js](https://nodejs.org) 22 以上 |
| 只查官方網站 | 程式擋住：AI 只拿得到這幾個工具 | 靠 AI 遵守說明書，程式擋不住 AI 用別的工具上網 |
| 創價學會全球網、池田大作官方網站的搜尋 | Worker 自動建索引 | 自己跑一次 `index`（約 35 分鐘）；沒建的話 AI 會用網路搜尋限定這兩個網域找網址，再讀原文 |

claude.ai 網頁、桌面 App 和手機只能用 MCP 版：那裡的抓網頁功能只能開對話裡出現過的網址，跑程式的環境預設也不能連外，skill 在那裡查不了官方網站。

## 安裝：Claude Code

在 Claude Code 裡輸入：

```
/plugin install sgi --marketplace cades/sgi-sources
```

（舊版 Claude Code 分兩步：`/plugin marketplace add cades/sgi-sources`，再 `/plugin install sgi@sgi-sources`。）

裝好後直接問就會用到，例如「御書裡怎麼說『一念三千』？」；也可以打 `/sgi:sgi 開目抄的重點`。想搜尋創價學會全球網和池田大作官方網站的話，打 `/sgi:setup` 建本機索引（見下面）。

- 更新：`claude plugin update sgi@sgi-sources`。
- 不想用外掛：把 `skill/sgi` 整個資料夾複製到 `~/.claude/skills/sgi`。

## 安裝：Codex

```sh
git clone https://github.com/cades/sgi-sources.git
mkdir -p ~/.agents/skills
cp -R sgi-sources/skill/sgi ~/.agents/skills/sgi
```

Codex 的沙盒預設不能連網，小程式會查不到東西。在 `~/.codex/config.toml` 加：

```toml
[sandbox_workspace_write]
network_access = true
```

這會讓 Codex 在沙盒裡跑的所有指令都能連網，自己決定要不要開。來源：[Codex 設定說明](https://learn.chatgpt.com/docs/config-file/config-reference)（2026-12 查）。

## 其他 AI 程式助理

把 `skill/sgi` 複製到那個工具讀 skill 的資料夾。工具不認得 skill 的話，也可以請它直接跑小程式：

```sh
node sgi.mjs search 開目抄 --sources gosho
node sgi.mjs read gosho/1/229
node sgi.mjs define 一念三千
node sgi.mjs --help
```

結果是 JSON，欄位跟 MCP 版的 `search`、`read`、`define` 一樣。

## 建本機索引（選配）

創價學會全球網和池田大作官方網站沒有能用的站內搜尋。想用關鍵字查這兩站，要先建一次本機索引：

- **Claude Code**：打 `/sgi:setup`。它會檢查 Node 版本、在背景建索引，跑完告訴你結果。這段時間可以照常聊天，但對話要開著；關掉的話再打一次 `/sgi:setup` 會接著抓。它也會給你可以貼到終端機跑的完整指令。
- **Codex**：說「幫我建 sgi 的本機索引」，或在終端機跑 `node ~/.agents/skills/sgi/sgi.mjs index`。
- **其他**：在終端機跑 skill 資料夾裡的 `node sgi.mjs index`。

說明：

- 存在 `~/.local/share/sgi-skill/index.sqlite`。設環境變數 `SGI_INDEX`（檔案路徑）或 `XDG_DATA_HOME` 可以換位置。
- 第一次約 35 分鐘：兩站約 2,100 頁，每秒最多抓 1 頁。之後再跑，sitemap 一天讀一次，只重抓有改過的頁。
- 中斷了再跑一次就會接著抓。中斷時正在抓的那幾頁，10 分鐘後的下一次執行才會補。
- `node sgi.mjs status` 看建到哪裡。建好之前也能查，結果會提醒「索引建立中」。
- 要刪掉就刪那個檔。
- 索引檔只給自己用，不要分享給別人，原因見[版權與使用範圍](../COPYRIGHT.md)。

## 要知道的限制

- **只查官方網站要靠 AI 自己遵守。** MCP 版的 AI 只拿得到這幾個工具；skill 版的 AI 還有自己的網路搜尋、抓網頁。說明書要它只用這 4 個官方網站，但程式擋不住。看到回答引用了別的網站，請它改用官方來源。
- **要允許連網和執行 `node`。** Claude Code 外掛已經在 `SKILL.md` 預先允許執行 `node …/sgi.mjs`；建索引時會寫入專案以外的 `~/.local/share/sgi-skill/`。
- **不做快取。** `read` 每次都從官網現抓，跟 MCP 版一樣。

## 給維護的人

- `skill/sgi/sgi.mjs` 是從 `src/cli-main.ts` 打包出來的單一檔案，讓使用者不用 `npm install`。`rules.md`、`workflows.md` 是從 `guide/` 複製的。
- 改了 `src/` 或 `guide/`，要跑 `npm run build:skill` 再 commit。`npm test` 會重新打包一次，跟 repo 裡的比對，不一致就失敗。
- 使用規則只改 `guide/rules.md`：MCP server 的 `instructions` 也是從這份來的。
