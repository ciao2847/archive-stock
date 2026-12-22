# M6 全庫藏智慧查詢助理｜QA 盲寫題庫進度報告（Antigravity）

- **目前輪次**：盲寫問法與獨立預期答案（第 1 輪）已完成（2026-12-22 13:55），**已停止並等待第 2 輪實測通知**
- **寫入範圍確認**：僅新增／更新 `inventory-assistant/qa/` 內檔案（[blind-phrasings.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/blind-phrasings.json)、[blind-answers.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/blind-answers.json)、[extra-fixtures.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/extra-fixtures.json)、[status.md](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/status.md)）；未修改 `src/`、共用基準檔、`claude/`、`codex/` 或舊 QA 目錄；未呼叫任何被測解析或查詢函式。

---

## 1. 禁讀檔案查核（盲寫紀律）

- **本輪執行期間開啟之禁讀檔案**：**0 個**。本輪全程未開啟、讀取或搜尋下列任何路徑：
  - `inventory-assistant/claude/`
  - `src/lib/inventory-assistant/parse-question.ts`、`lexicon.ts`、`answer.ts`、`rank-actions.ts`
  - `tests/inventory-assistant-questions.test.mts`
  - `src/components/assistant/`
- **跨輪次誠實備註**：本對話於先前 M6 第三輪驗收時（本盲寫任務啟動前），曾為判斷 17 題差異而讀過高階審查摘要 `inventory-assistant/claude/review.md`，亦曾於更早的 M3/M4 階段讀過舊版 `src/components/assistant/Assistant.tsx`；惟**從未讀過任何解析器、詞庫、排序器或問法測試原始碼**（`parse-question.ts`、`lexicon.ts`、`answer.ts`、`rank-actions.ts`、`tests/inventory-assistant-questions.test.mts` 均完全未接觸）。本輪所有 492 句盲寫問法皆從真實門市／倉庫使用者口語獨立撰寫，標記 `seen: false`。

---

## 2. 本輪交付與驗證摘要

| 檔案 | 內容與靜態驗證結果 |
| --- | --- |
| [blind-phrasings.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/blind-phrasings.json) | 涵蓋全部 **53 種問題**，共 **492 句**（`BP-001`–`BP-492`）：每種皆含 6 句多樣問法（指名、不指名、口語、簡短關鍵字、命令句、錯字／同音字）＋2 句反例（`contrast`）＋1–2 句接續追問（`followup`）；全部 `seen: false`，無重複題號或重複句 |
| [blind-answers.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/blind-answers.json) | 涵蓋全部 **53 種問題**（含全部 22 種 ✅），共 **110 筆**獨立手算預期答案（`BA-001`–`BA-110`），每種至少 2 筆；所有 🟡（11 種）與 ⬜（20 種）均分列 `currentExpected`（現況應回）與 `targetExpected`（目標應回）；明確涵蓋同名小晴不合併（`BA-001/004/007`）、Scope B 禁入 A、非管理員問帳務回無權限非 0（`BA-082/084/086/088`）、查無此人王大明回找不到非沒買過（`BA-010`）、寫入指令一律拒答（`BA-003/006/109/110`） |
| [extra-fixtures.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/extra-fixtures.json) | 保留原有 9 組情境相容性，**新增 5 組**（皆標記 `"addedInRound": "blind-question-bank"`）虛構試料與驗算公式（詳見第 3 節） |

- **靜態驗證通過**：JSON 解析、53 種 action 配額（每種 `phrasing >= 6`、`contrast >= 2`、`followup >= 1`、`answers >= 2`）、`phrasingId` 與 `fixtureScenario` 參照完整性、🟡／⬜ 雙預期欄位完整性全數驗證通過。

---

## 3. `qa/extra-fixtures.json` 新增試料摘要

為支援原試料缺乏之領域，於 `extra-fixtures.json` 新增 5 組獨立虛構情境（皆附 Scope B 對照防洩漏資料與手算公式）：
1. **`EXT-STALL-CHECKOUT`（攤位結帳）**：今日（2026-12-22）有效攤位單 `SO1`（400）、`SO2`（650）、取消單 `SO3`（750）、昨日單 `SO4`（300）、庫藏 B `SO5`（1000），供測 `stall.today`（1050 TWD）、`stall.top`（`P1` 6 張 / `P2` 3 個）與 `stall.orders`。
2. **`EXT-BUNDLE-CLAIMS`（套組認領與配單）**：套組 `BND1`（4 位、剩小綠／小白 2 空位）、配單 `BC1`（已付 300）、`BC2`（未付 150）、`BC3`（部分付差 200），另設庫藏 B `BND2`/`BC4`。
3. **`EXT-CLAIM-FORMS`（認領表單）**：開放中 `T1`（有效填單 2 份＋取消 1 份）、`T2`（有效 1 份）、已關閉 `T0`（5 份），另設庫藏 B `T3`。
4. **`EXT-FANMADE-ORDERS`（飯製訂單）**：`FO1`（已付清 400）、`FO2`（C2 欠 150）、`FO3`（C1 欠 200），另設庫藏 B `FO4`（600）。
5. **`EXT-PRODUCT-LOCATION-LABEL-PRICE`（儲位反查／低庫存／售價／標籤／版本／訂單付款日與來源／本批已叫貨／雙月結算）**：儲位 `A-01`/`A-02` 存放明細、低庫存門檻 `<=2`（`P2` 2 個）、公開售價（`P1` 100、`P2` 150，私密成本 45 禁外洩）、標籤狀態（`P1` 待印 2、`P2` 已印完）、多版本 `P1-V2`、訂單付款日／來源／已出貨 `O10`／本週區間、`T1` 已叫貨 `PO-T1-1`（3 件）與雙月歷史快照（A 4200、B 9900）。

---

## 4. 53 種問題句數統計表

| Action | 狀態 | `phrasing` | `contrast` | `followup` | 問法總數 | `blind-answers` 筆數 |
| --- | :---: | :---: | :---: | :---: | :---: | :---: |
| `customer.purchases` | ✅ | 6 | 2 | 2 | 10 | 3 |
| `customer.payments` | ✅ | 6 | 2 | 2 | 10 | 3 |
| `customer.shipping` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `customer.lookup` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `customer.ranking` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `order.items` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `order.balance` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `order.packing` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `order.payments` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `order.source` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `orders.today` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `orders.pending` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `orders.unpaid` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `orders.paid` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `orders.shipped` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `orders.range` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `procurement.current` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `procurement.unpaid` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `procurement.previous` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `procurement.ordered` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `product.stock` | ✅ | 6 | 2 | 2 | 10 | 3 |
| `product.locations` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `product.variants` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `product.buyers` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `product.price` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `product.labels` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `inventory.available` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `inventory.empty` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `inventory.fanmade` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `inventory.location` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `inventory.low` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `character.products` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `character.stock` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `character.works` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `character.empty` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `work.products` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `work.stock` | ✅ | 6 | 2 | 2 | 10 | 2 |
| `work.characters` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `work.empty` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `finance.history` | ✅ | 6 | 2 | 1 | 9 | 2 |
| `finance.period` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `finance.unsettled` | 🟡 | 6 | 2 | 1 | 9 | 2 |
| `finance.cost` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `stall.today` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `stall.top` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `stall.orders` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `bundle.status` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `bundle.unpaid` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `form.open` | ⬜ | 6 | 2 | 1 | 9 | 3 |
| `form.submissions` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `fanmade.orders` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `fanmade.unpaid` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| `packing.addons` | ⬜ | 6 | 2 | 1 | 9 | 2 |
| **合計（53 種）** | **22 ✅ / 11 🟡 / 20 ⬜** | **318** | **106** | **68** | **492** | **110** |

> 歷史進度：先前 M6 第三輪隔離站驗收與修復複測（0 P0／0 P1）完整紀錄仍保留於 [round3-report.md](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/round3-report.md)。本輪已停止，待收到第 2 輪通知與本機網址後再逐句實測並產出 `qa/question-bank-report.md`。
