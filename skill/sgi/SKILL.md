---
name: sgi
description: 只從創價學會官方網站查資料並回答：日蓮大聖人御書、法華經並開結、佛教哲學大辭典、創價學會全球網、池田大作官方網站、台灣創價學會。使用者問御書、法華經、佛法名詞、池田先生的指導或箴言、創價學會的教學，或要查證一段話的出處時使用。Use for questions about Nichiren's writings (Gosho), the Lotus Sutra, Buddhist terms, Daisaku Ikeda's guidance or SGI study material, answering only from official Soka Gakkai sources in Traditional Chinese.
allowed-tools: Bash(node "${CLAUDE_SKILL_DIR}/sgi.mjs" *)
---

# 創價學會官方資料

**動手查之前，先讀這份 SKILL.md 旁邊的 `rules.md`，回答時全程遵守。** 要查證引文、準備御書研讀、解釋名詞、找池田先生的指導時，照 `workflows.md` 的步驟做。

## 怎麼查

用 Node.js 22 以上執行這份 SKILL.md 旁邊的 `sgi.mjs`：

```bash
node "${CLAUDE_SKILL_DIR}/sgi.mjs" search 開目抄 --sources gosho
node "${CLAUDE_SKILL_DIR}/sgi.mjs" read gosho/1/229
node "${CLAUDE_SKILL_DIR}/sgi.mjs" define 一念三千
```

`${CLAUDE_SKILL_DIR}` 沒有自動換成路徑的話，換成這份 SKILL.md 所在的資料夾。

| 指令 | 做什麼 |
|---|---|
| `search <關鍵字…> [--sources gosho,lotus_sutra,twsgi,sokaglobal,daisakuikeda] [--page N]` | 查關鍵字，只回標題、出處、摘要和 refs |
| `read <ref 或網址> [--part N]` | 讀原文，每次都從官網現抓 |
| `define <詞> [--page N]` | 查佛教哲學大辭典 |
| `status` | 看本機索引建到哪裡 |

結果是 JSON，就是 rules.md 和 workflows.md 說的 search、read、define。出錯時訊息在 stderr、結束碼 1。

這個程式只連 4 個官方網站。如果因為沙盒不能連網而失敗（例如 `fetch failed`、`ENOTFOUND`），告訴使用者要允許連網；Codex 是在 `~/.codex/config.toml` 加 `[sandbox_workspace_write]` 和 `network_access = true`。

## 創價學會全球網、池田大作官方網站

這兩個網站沒有站內搜尋，要先建本機索引，search 才查得到。沒建的話，search 結果的 sources 會寫「沒有建這個網站的索引」。這時：

1. 告訴使用者可以建索引：`node "${CLAUDE_SKILL_DIR}/sgi.mjs" index`。第一次約 35 分鐘，之後再跑只抓有更新的頁；中斷了再跑一次就會接著抓。使用者要你幫忙跑的話，用背景執行，不要讓對話卡著等，用 `status` 看進度。
2. 沒有索引時，可以用網路搜尋找網址，但只能查這兩個網域（`site:www.sokaglobal.org`、`site:www.daisakuikeda.org`），找到網址後用 `read <網址>` 讀原文。網路搜尋的摘要不能拿來回答，一定要 read 讀過才能引用。
3. 使用者自己貼這兩個網站的網址，就直接 `read`。

## 不要用其他來源

這些規則要靠你自己遵守，程式擋不住。除了上面第 2 點找網址，不要用網路搜尋或抓網頁去讀其他網站；其他宗派、個人部落格、百科的解釋都不要拿來回答。
