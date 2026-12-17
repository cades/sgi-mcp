---
name: setup
description: 建立或更新 sgi 的本機索引（創價學會全球網、池田大作官方網站），讓 search 查得到這兩站。第一次約 35 分鐘。
disable-model-invocation: true
allowed-tools: Bash(node --version), Bash(node "${CLAUDE_SKILL_DIR}/../sgi.mjs" *)
---

# 建立 sgi 的本機索引

小程式是 `${CLAUDE_SKILL_DIR}/../sgi.mjs`。這個路徑沒有自動換成真的路徑的話，`sgi.mjs` 在這份 SKILL.md 上一層的資料夾。照順序做：

1. 跑 `node --version`。低於 22.13 的話，告訴使用者要先升級 Node.js（建索引要用 Node 內建的 SQLite），然後停下來。
2. 跑 `node "${CLAUDE_SKILL_DIR}/../sgi.mjs" status`，用一兩句話告訴使用者現在的狀態：還沒建、建到一半，或已經建好。已經建好的話，這次只會重抓有更新的頁，通常很快。
3. 用背景執行跑 `node "${CLAUDE_SKILL_DIR}/../sgi.mjs" index`。不要用 sleep 或迴圈等它，也不要一直查進度；背景執行結束時你會收到通知。
4. 告訴使用者：
   - 第一次約 35 分鐘：約 2,100 頁，每秒最多抓 1 頁。
   - 這段時間可以照常聊天，也可以照常查御書、法華經和辭典。兩站的搜尋會先提醒「索引建立中」。
   - 這個對話關掉的話，建索引會停下來；再打一次 `/sgi:setup` 會接著抓。
   - 不想一直開著對話，可以改在終端機跑 `node "<sgi.mjs 的完整路徑>" index`。把路徑換成實際的完整路徑給使用者。
5. 背景執行結束後跑 `status`，告訴使用者兩個網站各有幾篇。還有沒抓到的頁（例如暫時連不上）的話，說過一陣子再打一次 `/sgi:setup` 就會補抓。
