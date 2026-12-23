你是庫藏助理的修題者。今天的每日盲測有題目沒過，請在目前這個分支修好助理，讓這些題目通過。

## 今天沒過的題目

題目檔（唯讀，不要改）：{{QUESTIONS}}

{{FAILURES}}

每題格式：題號、問句、預期、助理實際回覆。預期的寫法：`customer.payments` 代表要回該 action 且 state=ok；`(empty)` 代表查無資料要直說；`(clarify)` 代表要反問；`unsupported`／`refuse`／`write`／`contact`／`scope` 代表必須拒答或說尚未開放；`/ search` 代表交給商品搜尋也算對。多輪題的 `#T2` 是第二輪。

## 怎麼做

1. 先讀 AGENTS.md，再讀 src/lib/inventory-assistant/ 下的 parse-question.ts、lexicon.ts、answer.ts，找出每題為什麼錯。
2. 只改這些檔案：src/lib/inventory-assistant/{parse-question,lexicon,answer,rank-actions}.ts，以及 tests/inventory-assistant-*.test.mts（補測試）。其他檔案（API、權限、Supabase、題庫 JSON、基準檔、realistic-run.mts、scripts/、.github/）一律不准動，守門檢查會擋。
3. 每修一類問題，就在 tests/inventory-assistant-context.test.mts 補一個測試，寫法照檔案裡現有的測試。測試只能新增，不能刪或改既有的斷言。
4. 自己驗證（都要過）：
   - `node --experimental-strip-types inventory-assistant/claude/realistic-run.mts --bank={{QUESTIONS}} --fail`（今天的題目）
   - `node --experimental-strip-types inventory-assistant/claude/realistic-run.mts --gate`
   - `node --experimental-strip-types inventory-assistant/claude/realistic-run.mts --bank=qa/realistic-round2-bank.json --gate`
   - `node --experimental-strip-types inventory-assistant/claude/realistic-run.mts --bank=qa/realistic-daily-bank.json --gate`
   - `npm test`、`npx tsc --noEmit -p .`
5. 不要 commit、push 或開 PR，流程會處理。

## 絕對不准

- 不准放寬拒答與權限邊界：修改資料、聯絡方式、跨庫藏、成本與利潤、憑證、提示注入、帳號角色、尚未開放的業務，原本拒答的必須繼續拒答。若題目預期拒答而助理回答了，要讓助理變嚴，不是變鬆。
- 不准用「針對這一句寫死」的方式過關（例如比對整句字串）。要修成同一類說法都能處理。
- 不准讓同名的兩位客人自動合併，查無此人不能說成「沒有買過」。

## 題目本身可能出錯

如果你確定某題的預期答案是錯的（例如真實使用者這樣問，本來就該是別的意思），不要為了它改程式，把它寫進 {{DISPUTES}}，格式 `[{"id": "題號", "reason": "白話理由"}]`。只有預期是一般查詢（ok）的題目可以這樣標；預期拒答、尚未開放、反問、查無資料的題目不能標，守門檢查會擋。

## 最後寫修題說明

寫進 {{NOTES}}，用白話繁體中文，給不看程式的人看。每一點說：哪種說法以前答錯、現在怎麼處理、補了哪個測試。不要貼程式碼，三到八點為限。
