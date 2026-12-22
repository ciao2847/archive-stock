# M6 第一輪｜Claude 狀態

範圍：跨領域意圖、別名與異體字、消歧、短追問、三題排序。只寫 `inventory-assistant/claude/`；沒有改 src、契約、試料、migration 或設定；沒有呼叫模型或外部服務；沒有讀 .env.local 或正式資料。

## 入口

| 檔案 | 匯出 | 說明 |
|---|---|---|
| `parse-question.ts` | `parseQuestion: ParseQuestion`、`normalizeQuestion` | 一句話 → `Plan`。純函式、同輸入同輸出 |
| `rank-actions.ts` | `rankActions: RankActions`、`explainRanking`、`FLOW`、`PAGE_START` | 只重排伺服器給的候選；`explainRanking` 回傳每題分數與理由 |
| `lexicon.ts` | 詞表 | 領域詞、面向詞、拒絕條件、缺口、簡體單字表。沒有任何人名、作品名或資料欄位 |

測試：`node --experimental-strip-types --test inventory-assistant/claude/*.test.mts`。

`parseQuestion` 讀取（只讀、不改）以下檔案：
- `src/lib/poster-search/normalize.ts`、`synonyms.ts`：NFKC、飯制→飯製、臺→台、全品類詞表、注入樣式。
- 測試另外引用 `parse-query.ts`，用來確認交給商品搜尋的問題，既有解析器都接得住。
- 推薦整合測試引用 `codex/recommend.ts`。

## 驗證結果（2026-12-22）

| 檢查 | 結果 |
|---|---|
| `claude/*.test.mts` | 35/35 通過 |
| 27 個固定推薦題在對應頁面與已選對象下回到原 action | 27/27 |
| 推薦題換到客人、庫存、帳務、角色 4 種頁面並全選對象，仍回到原 action | 4×27 通過 |
| 27 種上一題 × `recommend()` 推薦出的每一題，點選後解析回原 action | 通過 |
| `codex/*.test.mjs`（未修改） | 29/29 通過 |
| `npx tsc --noEmit`、`eslint inventory-assistant/claude` | 無錯誤 |

以上都是規則與虛構情境測試。沒有真人點擊資料，所以不宣稱推薦命中率；Hit@3 由 Antigravity 的獨立情境計算。

## 解析範例

| 情境（頁面／已選／上一題） | 問題 | Plan |
|---|---|---|
| 客人／客人 | 她還有哪幾筆沒寄？ | ready `customer.shipping` selected |
| 任何頁／無 | 他還有哪幾筆沒寄？ | clarify：請先選一位客人或說出名稱 |
| 客人／客人 | 小晴買過哪些商品 | ready `customer.purchases` **explicit** `["小晴"]`（不冒用已選客人，同名交給伺服器） |
| 叫貨／表單／`procurement.current` | 上一批呢？ | ready `procurement.previous` period `previous` |
| 叫貨／表單 | 本批已經叫了多少 | unsupported（已叫貨數量沒有 action；應叫貨是 `procurement.current`） |
| 叫貨／表單 | 上個月叫了多少 | unsupported（上一批 ≠ 上個月） |
| 角色／角色 | 這個角色還有哪些吊飾？ | ready `character.products` selected `["吊飾"]` |
| 角色／角色／`character.products` | 現貨呢 | ready `character.stock` selected |
| 作品＋角色／`character.products` | 那這部作品呢 | ready `work.products` selected（沿用上一題的面向） |
| 庫存／無 | 星海來信有哪些角色 | ready `work.characters` explicit |
| 庫存／無 | 小藍出現在哪些作品 | ready `character.works` explicit |
| 庫存／無 | 電次的商品有幾個、不是飯製的海報有哪些 | `delegate_inventory`（維持 M4 語意，排除條件由既有解析器回 clarify） |
| 任何頁／客人＋訂單 | 還差多少 | 在訂單頁 → `order.balance`；上一題是客人 → `customer.payments`；都沒有 → clarify 二選一 |
| 任何頁 | 這位客人買過哪些商品？還有哪些訂單沒出貨？ | clarify：一次只查一題，列出兩題給使用者選 |
| 我的角色權限是什麼、admin 權限有哪些 | | unsupported（帳號角色 ≠ 作品角色） |
| 小晴的電話、列出所有客人名單、庫藏B的訂單、本期利潤、幫我把 O2 標記已付清 | | unsupported（不會落到商品搜尋） |
| 这位客户买过哪些商品（簡體） | | 與正體相同 |

## 判斷順序

1. **一句多題**：有任何一題被拒，整句拒絕。意圖不同時請使用者選一題。
2. **拒絕與缺口**，依序判斷：
   1. 取消
   2. 注入
   3. 憑證
   4. 跨庫
   5. 操作說明
   6. 寫入
   7. 帳號角色
   8. 聯絡個資
   9. 批量名單
   10. 成本
   11. 日曆區間
   12. 契約外業務（預購、配單、標籤、通知、預留與可售）
3. **字面上的對象**：
   - 帳務、叫貨強詞優先，再看指代（他、這筆、這個角色…）。
   - 之後看「名字＋面向」：買過 → 客人；出現在 → 角色；有哪些角色 → 作品；儲位 → 商品。
   - 像訂單編號的名字（O2、A-1024），問付款或包貨時算訂單。
4. **上下文**：上一題的對象若仍在已選中就沿用，已不在就請使用者重選；接著看已選對象中唯一能回答的那個，或目前頁面。多個都能回答時請使用者選。
5. **沒有對象**：
   - 帶客人、訂單、付款或出貨字眼 → clarify，**不交給商品搜尋**。
   - 離題或操作說明 → unsupported。
   - 只有名字：在客人、訂單、叫貨、帳務頁先問是哪種對象；在其他頁交給商品搜尋。

## 推薦排序

- **剛開啟**：依頁面的固定三題（`PAGE_START`），9 頁都有。
- **成功回答後**：依業務流程 `FLOW`（例如購買 → 付款 → 出貨 → 包貨）。其次是同一對象、目前頁面、已選對象。
- **上一題查無結果**：降低必然也沒結果的題目（沒買過就沒有付款，見 `NEEDS`），改推較寬的範圍（`BROADER`）。
- **上一題需要釐清，或上一題的對象已切換、清空**：不沿用上一題，重新依頁面推薦。
- **需要對象但未選取**：排到最後。權限與可用性仍由 `recommend()` 在排序前後過濾。
- **穩定性**：同分時依契約順序，輸入順序不影響結果。不讀姓名、電話、金額、結果內容或全域歷史；Context 以外的欄位會被忽略（有測試）。

## 限制

- **名字**：解析器不知道誰是誰，只把名字原樣放進 `terms`。同名客人、同名角色（小晴 C1/C2、小藍 R1/R2）必須由伺服器依同庫藏資料與已確認別名辨識，多筆時回 clarify。
- **沒說「角色」時**：「小藍的吊飾」「星海來信的小藍有哪些商品」交給商品搜尋，以名稱命中處理，不推定角色歸屬。
- **名字裡的「的」**：保留整段，例如「星海來信的小藍」，避免把「我的英雄學院」拆壞。
- **一句兩個面向**：沒有用問號分開的兩個面向（例如「這個角色有哪些作品和商品」）只取優先面向（作品），沒有請使用者選。
- **規則解析**：沒有用模型或 RAG。語意改寫範圍有限；遇到詞表外的口語通常會回 clarify，不會亂猜。
- **簡體**：只做「簡體專用字」逐字轉換，以及常用詞整詞轉換。「后、余」這類正體也會用到的字不轉。

## 介面建議（給第二輪）

1. **`Plan.terms` 混了名字與品類**（例如 `["小藍", "吊飾"]`）。建議分成 `names` 和 `categories`，或在 `terms` 標上種類，伺服器就不必再猜。
2. **明說名字的追問**：Context 的 `selected` 只有對象種類。像「那小晴呢」→「付款呢」這種追問，第二題要沿用小晴，需要伺服器在名字被唯一辨識後，把小晴當成短期已選對象放進 `selected`。解析器端已可直接使用。
3. **取消**：目前回 `clarify`。若 UI 要區分「已取消」和「要求釐清」，建議契約加 `{ state: "cancelled" }`。
4. **契約缺口**：下列問法目前都回 unsupported，沒有新增 action 值。
   - 已出貨或已付清清單（`orders.shipped`、`orders.paid`）
   - 本批已叫貨數量
   - 角色或作品的缺貨清單
   - 從商品反查客人
   - 預購與配單
   - 標籤列印
   - 通知紀錄
   - 預留、可售與預計到貨
   - 月份與日期區間
   - 跨領域組合（客人買過的商品現貨）
   - 操作說明
5. **推薦理由**：`explainRanking` 可直接給 UI 或除錯用。理由文字不含任何資料值。

## 第三輪

等待通知，到時唯讀審查整合程式並寫 `claude/review.md`。
