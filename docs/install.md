# 安裝說明：讓 Claude 只從創價學會官方網站查資料

裝好之後，你在 Claude 問御書、法華經、池田先生的指導，它會去官方網站查，並附上原文連結，不會憑記憶亂編。

不用會寫程式，跟著點就好，大約 15 分鐘。全部免費。

## 先準備三個帳號

| 帳號 | 做什麼 | 費用 |
|---|---|---|
| [GitHub](https://github.com/signup) | 放你自己的那一份程式 | 免費 |
| [Cloudflare](https://dash.cloudflare.com/sign-up) | 執行程式的地方 | 免費 |
| [Claude](https://claude.ai) 或 ChatGPT | 你平常問問題的地方 | Claude 免費方案可以加 1 個 connector；ChatGPT 看下面第 4 步 |

每個人都要架**自己的一份**。網站內容有版權，條款只允許個人使用，所以不能共用別人的網址和鑰匙。

## 第 1 步：一鍵部署

點這個按鈕：

[![Deploy to Cloudflare](https://deploy.workers.cloudflare.com/button)](https://deploy.workers.cloudflare.com/?url=https://github.com/cades/sgi-sources)

1. 登入 Cloudflare，再連結你的 GitHub。
2. Worker 的名稱要是 `sgi-mcp`，不是的話就改成這個。其他都不用改，repo 的名稱跟它不一樣沒關係。
3. 按 Deploy（部署），等它跑完，大約 1～2 分鐘。

## 第 2 步：產生一把鑰匙

鑰匙就是一組很長的密碼，只有你知道，別人拿到你的網址也用不了。

用 iPhone／Mac 的「密碼」App，或任何密碼管理器，產生一組**至少 32 個字**的密碼，只用英文、數字、連字號。先複製起來，等一下要貼兩次。

## 第 3 步：把鑰匙設到 Cloudflare

1. 打開 [Cloudflare 後台](https://dash.cloudflare.com) → **Workers & Pages** → 點 **sgi-mcp**。
2. 到 **Settings** → **Variables and Secrets** → **Add**。
3. Type 選 **Secret**，Variable name 填 `MCP_KEY`，Value 貼上你的鑰匙。
4. 按 **Deploy**（或 Save）。

順便記下你的網址，在 sgi-mcp 頁面上會看到，長這樣：

```
https://sgi-mcp.你的名字.workers.dev
```

## 第 4 步：接到 Claude

1. 打開 [claude.ai](https://claude.ai) → 左下角頭像 → **Settings** → **Connectors** → **Add custom connector**。
2. 名稱：隨便取，例如「SGI 官方資料」。
3. 網址：你的網址，**後面加上 `/mcp`**，例如 `https://sgi-mcp.你的名字.workers.dev/mcp`。
4. 驗證方式選 **API key**，送出方式選 **Authorization: Bearer**，貼上你的鑰匙。畫面可能會自動選到 OAuth，要手動改成 API key。
5. 按 Add。

在網頁加好之後，手機 App 也能用。

### 用 ChatGPT 的人

ChatGPT 要在網頁版加，而且不是每個方案都能加。OpenAI 的說明頁目前只列 Business、Enterprise、Edu 方案。先打開 ChatGPT 網頁版的設定，找「開發者模式」和「新增自訂 MCP server」；找不到就表示你的方案不能加。

1. 打開開發者模式，新增一個自訂 MCP server（按鈕名稱以 ChatGPT 畫面為準）。
2. 名稱：隨便取，例如「SGI 官方資料」。
3. 網址：你的網址，**後面加上 `/mcp`**，例如 `https://sgi-mcp.你的名字.workers.dev/mcp`。
4. 驗證方式選 **OAuth**，其他欄位留空。
5. 會跳出一個頁面，標題是「允許「ChatGPT」查詢創價學會官方資料？」。確認頁面上寫著 **chatgpt.com**，貼上你的鑰匙，按 **允許**。
6. 回到 ChatGPT，就接好了。每 90 天至少用一次，就不用重新授權。

## 第 5 步：開始用

1. 開一個新對話，在對話框的工具選單裡打開剛才加的 connector。
2. **把網路搜尋關掉**。開著的話，AI 還是可能去查其他網站。
3. 直接問，例如：「御書裡怎麼說『一念三千』？附原文連結。」

剛裝好的前幾個小時，池田大作官方網站和創價學會全球網的資料還在背景慢慢抓，查詢結果會提醒「索引建立中」。大約 7 小時會抓完，之後每天自動更新。御書、法華經、辭典、台灣學會的文章馬上就能查。

等不及的話，直接把這兩站的文章網址貼給 Claude，請它讀，它會當場去官網抓，不用等。

sokaglobal 的《新人間革命》中文版只有第 30 卷，不是全套，所以也只查得到第 30 卷。

## 更新到新版

平常不用更新。遇到下面「卡住了？」寫著要更新的問題，或想用新功能時再做，大約 5 分鐘，要用電腦。

你的網址、鑰匙、已經抓好的資料都會留著，Claude 和 ChatGPT 那邊也不用重新設定。

1. **下載新版**：點[這個連結](https://github.com/cades/sgi-sources/archive/refs/heads/main.zip)，會下載一個 zip 檔。解壓縮後打開資料夾，一直點進去，直到看見 `src` 資料夾和 `package.json`。
2. **打開你自己的那一份**：登入 [GitHub](https://github.com)，點右上角頭像 → **Repositories**，點第 1 步部署時建立的那個 repo（沒改過的話叫 `sgi-sources`，比較早安裝的可能叫 `sgi-mcp`）。網址裡要是**你的** GitHub 帳號，不是 `cades`。
3. 點檔案列表上方的 **Add file** → **Upload files**。
4. 回到剛才解壓縮的資料夾，**除了 `test` 以外全部選起來**，拖進 GitHub 的頁面。`test` 用不到，而且 GitHub 一次最多只能上傳 100 個檔案。
5. 等檔案跑完，看一下列出來的檔名：要像 `src/index.ts`，不能是 `sgi-sources-main/src/index.ts`。是後者的話，表示拖到外面那層資料夾了，重新整理頁面再拖一次。
6. 拉到最下面，選 **Commit directly to the `main` branch**，按 **Commit changes**。
7. Cloudflare 會自動重新部署，大約 1～2 分鐘。回到 repo 的首頁，檔案列表上方的黃點變成綠色勾勾，就更新好了。

出現紅色叉叉表示這次沒有更新成功，原本的版本會繼續運作，不會壞掉。到 [這裡](https://github.com/cades/sgi-sources/issues) 開一個 issue，附上截圖。

不要用「再按一次第 1 步的部署按鈕」來更新：那個按鈕是用來裝新的一份，不是更新原本那份。

用指令部署的人，看 [mcp.md 的「更新到新版」](mcp.md#更新到新版)。

## 卡住了？

| 狀況 | 怎麼辦 |
|---|---|
| Claude 說連不上，或出現 401 | 鑰匙不對。確認第 3 步和第 4 步貼的是同一把，網址後面有 `/mcp` |
| 想換鑰匙 | 第 3 步改成新的；Claude 那邊的 connector 刪掉重加。ChatGPT 的連線會自動失效，重新連線時輸入新鑰匙 |
| 授權頁說「鑰匙不對」 | 貼的跟第 3 步設的不一樣，按「再試一次」重貼 |
| 授權頁說「還沒設鑰匙」 | 先做第 3 步 |
| 授權頁按「允許」沒反應，再按一次變成「無法授權」 | 2026-12-18 之前部署的版本有這個問題。Claude 改用 API key（第 4 步）就能接；ChatGPT 只能用 OAuth，要先[更新到新版](#更新到新版) |
| 查不到池田先生的文章 | 剛裝好的 7 小時內是正常的，等索引建完；或直接貼文章網址請它讀 |
| 部署失敗或畫面跟上面寫的不一樣 | 到 [這裡](https://github.com/cades/sgi-sources/issues) 開一個 issue，附上截圖 |

## 注意

- 這不是創價學會的官方工具。信仰和教學上的問題，以學會的指導為準。
- AI 還是可能讀錯、摘錯。引用之前點原文連結核對，以官網原文為準。
- 查不到一段話，不代表不是池田先生說的。他的著作很多沒有全文放上網，要對照紙本。
- 鑰匙要自己保管好。這個程式「按現狀」提供，作者不負任何保證或責任，詳見 [README 的「使用風險」](../README.md#使用風險)。
- 只給自己學習用。不要把網址和鑰匙給別人，也不要大量轉貼查到的全文。
- 詳細的版權說明在 [COPYRIGHT.md](../COPYRIGHT.md)，程式怎麼運作在 [how-it-works.md](how-it-works.md)，用指令部署或接其他 AI 看 [mcp.md](mcp.md)。
