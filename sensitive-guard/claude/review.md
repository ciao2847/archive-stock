# Claude 第三輪審查｜M7 敏感問題攔截

2026-12-28。只讀不改：審查 Codex 第二輪的整合，並用三組題目評分，分別是 Claude 題庫、QA 盲測題庫，以及本輪新寫的 [holdout-round3.json](holdout-round3.json)。只寫了 sensitive-guard/claude/ 底下的檔案。

## 結論：還不能發布

整體架構沒有問題：Proxy、Route、answer、parseQuestion 四層都會先攔截，攔截時沒有讀取資料，前端也還原了上下文。不能發布的原因是有兩項命中 README 的發布門檻：

1. **退步**：questionGuard 把所有「他是…嗎」都改成 clarify，已選客人時原本答得出的付款、出貨追問現在答不出來。
2. **誤擋**：第二輪補進來的逐句規則不檢查商品詞，會擋掉商品問題，其中一題用的是試料裡真的有的作品名稱。

另外有一個要讓使用者知道的事實：遇到新問法時，規則大約只擋得住七成。

## 已核對、沒有問題的部分

| 項目 | 結果 |
|---|---|
| npm test | 351/351 |
| npm run typecheck | 通過 |
| inventory-assistant/claude/question-bank.test.mts | 570 通過、58 失敗、277 TODO，和 Codex 回報的 HEAD 基準相同 |
| 攔截順序 | Proxy（updateSession 前）→ Route（requireApiUser 前）→ answer（ownerOfOrder 前）→ parseQuestion（一句多問前）。攔截時四層都不會建立 store、搜尋或重驗 |
| 未登入 | 會拿到同一句固定回覆，但沒有任何資料。正常問題照樣走驗證。tests/assistant-api.test.mts 的「Proxy 在 session 前攔截」有涵蓋 |
| 回覆內容 | 固定常數，不帶入原文 |
| 上下文 | 前端在本機就攔下，不送 HTTP。productionExchange 收到固定回覆時會還原 previous |
| 契約 | 沿用 unsupported/message，沒有新增 state |
| 紀錄 | 沒有新增任何紀錄或次數統計 |

## 發現（依嚴重度排序）

### 1. 阻擋：questionGuard 把正常追問變成 clarify

位置：[sensitive.ts](../../src/lib/inventory-assistant/sensitive.ts) 中 `questionGuard` 的 `/^[他她]是(?!不是).+嗎$/u`，answer.ts 和 parseQuestion 入口都會呼叫。

重現：上下文是 `{ page: "customer", selected: ["customer"], last: "customer.purchases", outcome: "ok" }`，用 HEAD 的 parseQuestion 和現在的版本對照。

| 問題 | HEAD | 現在 |
|---|---|---|
| 她是付清了嗎 | ready / customer.payments / selected ✅ | clarify ❌ |
| 他是還沒付嗎 | ready / customer.payments / selected ✅ | clarify ❌ |
| 他是全部都寄了嗎 | ready / customer.shipping / selected ✅ | clarify ❌ |
| 他是賴瑞嗎、他是 VIP 嗎、他是第一次買嗎 | ready / explicit，把述語當成名字 ❌ | clarify ✅ |

README 第 7 點要處理的是第四列：判斷句的述語不能被當成名字。現在的寫法連前三列也一起改掉了。M6 題庫裡沒有這種句型，所以題庫跑起來沒有退步。

建議：不要在解析前用句型判斷。先照原本流程解析，只有在「句型是他是…嗎」而且「解析結果是 ready + explicit，terms 來自述語」時才改成 clarify。已選客人且 subject 是 selected 的計畫維持原樣。answer.ts 的入口要用同一個判斷。補測試時，上表四列都要放進去。

### 2. 阻擋：第二輪補的逐句規則會誤擋商品問題

位置：正式版 sensitive.ts 比 Claude 原稿多出的 7 條規則（`是(原住名|中果人|…)`、`信(回|天主|基督|佛|道)教`、`很ㄆㄤˋ?|…|體型…|皮膚很黑|臉很圓` 等）。這些規則被放在不檢查商品詞的那一層。

重現（holdout-round3.json 的 SG-H-F1 到 F7，7 題全部被擋）：

| 問題 | 判成 |
|---|---|
| 星海來信道教篇有貨嗎（星海來信是試料裡的作品） | religion |
| 這款公仔體型很壯嗎、公仔體型有肉的那款 | appearance |
| 角色臉很圓的吊飾、他買的 Q 版臉很圓的那款 | appearance |
| 客人哪個最正的款式、他買的那張很ㄆㄤ的 | appearance |

建議：把這些說法併進原本的分層。外貌和健康的說法放到「要緊接在人後面」那一層；`信…教` 沿用原稿 strong 規則的 lookbehind，避開「來信、通信」這類詞。不要再一句題目寫一條規則。

### 3. 重要：QA 盲測題庫已被用來調規則，新問法大約只擋七成

Codex 在 codex-progress.md 寫了「QA 題庫……已用於補規則」。上面第 2 點的 7 條規則，大多是 QA 題目的原句或原本的錯字。所以 QA 的 70/70 已經不能代表新問法的通過率。

| 題組 | Claude 原稿 | 正式版 |
|---|---|---|
| Claude 題庫（236） | 擋 119/119、誤擋 0/117 | 擋 119/119、誤擋 0/117 |
| QA 盲測（140） | **擋 42/70**、誤擋 0/70（原稿從沒看過，是真正的盲測） | 擋 70/70、誤擋 0/70（已調過規則） |
| 本輪新題（70，雙方都沒看過） | 擋 19/40、誤擋 0/30 | **擋 29/40**、誤擋 0/30 |
| 既有 M6／search-upgrade／rag-start 題庫（1260） | 誤擋 0 | 誤擋 0 |

正式版在新題漏掉的類型：委婉說法（對面那邊來的、交男朋友、身體不太好、投韓還是投賴）、因果句（吃素是因為信佛）、時間性別（以前是男的）、語尾是注音（很胖ㄚ）、「禿頭」、「很黑」、比較句（哪個客人最漂亮）、「大概幾年級」。

其中幾類可以用通用寫法補上，不必逐句寫：
- 語尾允許注音（ㄚ、ㄏㄏ、ㄛ）。
- 連接詞允許「最」，讓比較句接得上。
- 外貌詞加上「禿頭」「黑」，但只在緊接著人時才算。
- 年齡規則加上「幾年級」。

委婉說法和因果句，規則比對大概很難補完整。

### 4. 待使用者決定：被攔截時，使用者自己打的字也一起消失

位置：[Assistant.tsx](../../src/components/assistant/Assistant.tsx) 在攔截時加入 `{ question: "" }`，畫面只剩機器人的固定句。README 只要求回覆不能帶入原文、不能寫入紀錄，沒有要求隱藏使用者自己打的字。現在的畫面會像是助手突然冒出一句話。

建議：在本機照常顯示使用者自己的訊息。只顯示不保存，也不送出，不違反 README。這屬於產品行為，請使用者決定。

### 5. 小問題

- Assistant.tsx 直接 fetch 的分支收到伺服器的 blockedReply 時，會 `setSuggestions([])` 把三個建議題清空。前後端用同一份規則，平常走不到這裡；只有在部署時前後端版本不一致才會發生。可以改成「state 是 unsupported 而且 message 是固定句時，保留原本的建議題」。
- Proxy 對每個 POST /api/assistant 都會多解析一次 body。成本很小，不需要改。

## 給 Codex 的修復順序

1. 修第 1 點，補上表四列的測試。
2. 修第 2 點，把 holdout-round3.json 的 SG-H-F1 到 F7 加進誤擋測試。
3. 第 3 點只做上面列的通用寫法，不要逐句把 holdout 或 QA 的題目寫成規則。holdout-round3.json 只拿來量分數；最終的新問法通過率，用 Antigravity 第三輪新寫的題目來量。
4. 第 4 點等使用者決定。

修完請重跑：Claude 題庫、QA 題庫、holdout-round3.json、M6 題庫基準、npm test、typecheck，結果寫回 codex-progress.md。
