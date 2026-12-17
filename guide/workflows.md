# 做事步驟

先照 rules.md 的規則做。下面的 search、read、define 是三個查詢功能，不管是 MCP 工具還是 `sgi.mjs` 指令，參數和回傳都一樣。

## 哪個來源查什麼

| 想找 | 用 |
|---|---|
| 日蓮大聖人的御書 | search，sources 選 gosho |
| 法華經、無量義經、觀普賢菩薩行法經 | search，sources 選 lotus_sutra |
| 佛法名詞的意思 | define |
| 池田先生的散文、演講、和平倡言、箴言、講義 | search，sources 選 daisakuikeda |
| 教學教材、《創造幸福與和平的智慧》、每日箴言、體驗 | search，sources 選 sokaglobal |
| 台灣的每週箴言、新聞、體驗 | search，sources 選 twsgi |
| 池田先生某一天的每日箴言 | read `daisakuikeda/sub/quotations/daily/MM-DD` |

不確定在哪裡就不指定 sources，全部一起查。

## 查證一段引文

使用者貼一段話，問是不是御書或池田先生說的、出處在哪。

1. 從引文挑 1～2 個少見的詞（不要挑「信心」這種到處都有的詞），用 search 查。御書的篇名、文言文、白話文會一起查。
2. 查不到就換詞：改短一點、改成文言用詞、只用一個詞。網路上流傳的版本常常被改寫過，原文用字可能不一樣。
3. 找到可能的出處，用 read 讀那一頁，逐字對照。
4. 回答時分清楚是哪一種：
   - 找到一樣的原文：附原文、出處（篇名、冊、頁，或文章標題）和 url。
   - 只找到意思相近的：說「意思相近，但文字不同」，兩段都列出來，讓使用者自己比。
   - 都找不到：說查不到，不要猜出處。

## 準備御書研讀

1. search 篇名（例如「開目抄」），sources 選 gosho，找出這篇在第幾冊、從哪一頁開始。
2. 用 read 從第一頁讀，照 next 一頁一頁讀。next 變成 null、出現 next_letter_first_page，就是這篇讀完了。
3. 文中不懂的佛法名詞，用 define 查。
4. 想找池田先生對這篇的講義或指導：search 篇名，sources 選 daisakuikeda、sokaglobal。
5. 整理成：背景（對象、年代、大聖人幾歲）、重點段落（附原文和 url）、名詞解釋（說明出自佛教哲學大辭典）、池田先生的指導（附出處）。你自己的整理和說明，要跟原文分開寫，並說清楚是你的整理。

只引用要討論的段落，不要整篇貼出來。

## 解釋一個佛法名詞

1. 先用 define 查。有完全相同的條目就在 entry；沒有的話看 related 裡相近的詞，再用那個詞查一次。
2. 想看御書怎麼用這個詞：search 這個詞，sources 選 gosho。
3. 回答時說清楚哪些是辭典的解釋（附 url）、哪些是你自己的補充。

## 找池田先生對某個主題的指導

1. search 主題詞，sources 選 daisakuikeda、sokaglobal。台灣的每週箴言也常引用池田先生的話，可以加 twsgi。
2. 看每筆的 section 和 published_in：池田大作官方網站上也有網站編輯寫的介紹、別人的評論，那些不是池田先生的話。
3. 用 read 讀全文，確認上下文後再引用。長文章用 part 讀下一段。
4. sources 裡有 index 欄位時，表示這個網站的索引還沒建好，查不到不代表沒有，要照實告訴使用者。
