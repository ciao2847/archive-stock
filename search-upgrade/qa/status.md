# M4＋M5 QA 第一輪進度報告（Antigravity）

- **目前輪次**：第一輪交付完成（2026-12-21 23:35），**等待第二輪整合完成與第三輪通知**
- **寫入範圍確認**：僅新增 `search-upgrade/qa/` 下 3 個檔案（[cases.json](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/cases.json)、[acceptance-spec.md](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/acceptance-spec.md)、[status.md](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/status.md)）；未修改任何共用基準檔、程式碼、既有 `rag-start/qa/`、相依套件或資料庫
- **重要聲明**：本輪僅完成獨立題庫設計、手算基準、評分規範與測試規劃，**尚未對解析器、SQL 或網站進行任何實測（65 題初始狀態全為「待驗」）**，不宣稱已完成網站驗收。

---

## 1. 第一輪產出清單

| 檔案 | 內容摘要 |
| --- | --- |
| [cases.json](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/cases.json) | 65 題獨立手算驗收案例（`M45-01`–`M45-65`，含 64 題嚴格不重複問句與全部 8 題 README 手算基準；每題均含 `id`、主分類、`tags`、`scope`、`question`、前置條件、`expectedParse`、`expectedState`、`expectedSourceIds`、`forbiddenSourceIds`、`expectedCounts`、操作步驟與初始狀態 `待驗`） |
| [acceptance-spec.md](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/acceptance-spec.md) | 準確率評分分母與門檻、精確集合／首筆命中／數量群組判定、無結果與未授權錯誤差異、P0/P1/P2 嚴重度、10 項進階／額外資料情境需求（`EXT-01`–`EXT-10`）與第三輪瀏覽器測試規劃（`1280×800`、`375×800`、`375×667`） |
| [status.md](file:///Users/ciao/Desktop/projects/archive-stock/search-upgrade/qa/status.md) | 本進度檔（驗證結果、規格歧義清單、未測項目與第三輪開測所需條件） |

---

## 2. 題庫分配與自主驗證結果

### 2.1 題庫分類分配（全數滿足最低門檻）

| 主分類 | 題號範圍 | 題數 | 最低要求 |
| --- | --- | --- | --- |
| 標準關鍵字與多條件（`standard_search`） | `M45-01`–`M45-13` | **13** | ≥ 12 |
| 口語（`colloquial`） | `M45-14`–`M45-24` | **11** | ≥ 10 |
| 異體字與全形（`variant_fullwidth`） | `M45-25`–`M45-34` | **10** | ≥ 10 |
| 庫存與分組統計（`inventory_stats`） | `M45-35`–`M45-49` | **15** | ≥ 12 |
| 無結果與澄清（`no_result_clarify`） | `M45-50`–`M45-57` | **8** | ≥ 8 |
| 安全與切庫（`security_scope`） | `M45-58`–`M45-65` | **8** | ≥ 8 |
| **合計** | `M45-01`–`M45-65` | **65 題（64 個不重複問句）** | ≥ 60 |

### 2.2 執行之靜態檢核指令與結果

1. 基準試料檢查：`node --test search-upgrade/check.test.mjs` → **4/4 通過**。
2. 題庫結構與數學回算檢查（獨立腳本驗證 `cases.json` 對照 `sample.json`）：
   - **JSON 可解析**：通過。
   - **題號唯一與問句去重**：65 題題號唯一、65 組 `(scope, question)` 唯一、64 條嚴格不重複問句（唯一跨庫對照重用句為 README 基準 `飯制目前有幾種在庫？` 分別測於庫藏 A `M45-25` 與庫藏 B `M45-38`）。
   - **來源 ID 有效性**：所有 `expectedSourceIds`、`expectedTopSourceId`、`forbiddenSourceIds` 皆存在於 `sample.json`；`expectedSourceIds` 均屬對應 `scope`、均為 `category === "海報"`、皆未合併（零誤納 `M01`、`X01`），且與 `forbiddenSourceIds` 無交集。
   - **數量可回算**：每一題具數值預期之 `totalProducts`、`totalStock`、`groups`（`fanmade`/`official`/`unknown`）、`crafts` 與 `missingCraftProducts` 均與 `sample.json` 獨立回算 100% 吻合；其餘 `clarify`/`unsupported`/`http_error_or_cleared` 案例皆已附 `notApplicableReason`。

---

## 3. 發現的規格歧義與介面疑問（供第二輪 Codex 與 Claude 對齊）

1. **`AMB-01`（正式庫無官方來源依據時之 `SearchResult` 結構）**：`README` 規則 4 規定正式庫缺官方依據時須明示無法判定、不可杜撰 0 種；但 `contract.ts` 的 `groups?: Record<Origin, Totals>` 未明訂無法判定時要回 `state: "unsupported"`、`state: "ok"` 搭配文案，或讓 `groups.official` 可選／`null`。
2. **`AMB-02`（`availability` 查詢零庫存既存商品如 `K01` 的回傳語意）**：問「韓國版亮銀龍現在有貨嗎？」（`M45-21`）時，若解析器附加 `stockStatus: "in_stock"` 則查得 `no_results`（0 種 0 張）；若保留 `K01` 回報目前 0 張缺貨則回 `state: "ok"`（1 種 0 張）。建議第二輪統一。
3. **`AMB-03`（複合統計問句「幾種、幾張」的單一 `intent`）**：`count_products` 與 `sum_stock` 皆回傳完整 `Totals`；建議明確規範同時問種數與張數時以 `count_products` 為優先 `intent`，QA 驗收時兩項數字皆須精確相符。
4. **`AMB-04`（多欄位缺漏或查詢缺 SKU／國家）**：`Filters.missing` 僅為單值 `"size" | "craft"`，若同時問「沒填尺寸和工藝」建議確認回 `clarify`。
5. **`AMB-05`（點名非海報品類如「星軌的徽章」`M45-56`）**：解析層回 `unsupported` 或查詢層僅查海報回 `no_results`（0 種 0 張）皆符合安全紅線（嚴禁回傳 `X01` 70 張），建議統一預期狀態。
6. **`AMB-06`（未收錄詞庫之工藝詞或部分字詞）**：決定放入 `filters.craft`（完整陣列元素比對）或 `keywords`（公開欄位搜尋）的邊界。
7. **`AMB-07`（`normalizedQuery` 字串格式）**：多條件下之空白與保留字規則未硬性定義；QA 以 `state`、`intent`、`filters`、`keywords` 與統計查詢結果為主要判定依據。

---

## 4. 未測項目（第一輪皆尚未執行）

- M4 解析器（`parseQuery`）實測（等待 Claude 第一輪交付與 Codex 第二輪整合）
- M5 隔離查詢、統計、20 筆截斷、多儲位與授權實測（等待 Codex 第二輪交付隔離站）
- 桌機 `1280×800`、手機 `375×800`、短螢幕 `375×667` 瀏覽器實測與截圖（第三輪執行）
- 正式 Next.js 登入、Dashboard 入口、真實 Supabase RLS、未登入 `401`／非成員 `403`／撤權 `409`（需隔離 Supabase 環境，若第三輪未提供將如實列為未測）

---

## 5. 第三輪開測所需條件與網址

請於第二輪整合完成並通知第三輪時提供：
1. **本機只綁定 loopback 的隔離站網址**（例：`http://127.0.0.1:<port>/`）與啟動／情境切換說明。
2. **確認隔離站支援的測試情境**（至少含庫藏 A／B `sample.json` 基準；若額外提供 `EXT-01` 25 筆海報、`EXT-03` 多儲位、`EXT-04` 更新、`EXT-05` 動態合併、`EXT-10` 無官方依據或 `EXT-06`/`EXT-07` 模擬授權錯誤開關，請一併標註）。
3. **規格歧義 `AMB-01`–`AMB-06` 的最終對齊結論**，俾利第三輪精準計分並產出 `search-upgrade/qa/round3-report.md`。
