# 海報搜尋上線前實測報告（3210 純海報版，Antigravity）

- **實測日期**：2026-12-21 22:55（+08:00）
- **受測站台**：`http://127.0.0.1:3210/`（Codex 更新後之純海報隔離示範站 `rag-start/codex/server.mjs`，預設採**正式站搜尋模式 `search_only`**，不接 AI、免登入、純記憶體 PGlite、純虛構海報資料 `P01`–`P03` 與 `B99`）
- **測試瀏覽器與尺寸**：Playwright Chrome，桌機 `1280×800` 與手機 `375×800`
- **執行邊界確認**：全程未修改任何程式碼、相依套件、資料庫或共用檔；僅更新 `rag-start/qa/` 檔案與去識別化截圖
- **總體結論**：**0 P0／0 P1**；改寫後之 15 題純海報案例（`TC-01`–`TC-15`）於桌機 `1280×800` 與手機 `375×800` **15/15 全數通過**；Codex 既有測試 `rag-start/codex/qa.test.mjs`（12/12）與 `rag-start/codex/browser.mjs` 均相容通過；前輪回報的 3 項隔離站 P2（`/favicon.ico` 404、`body` 外距 16px、`TC-15` 驗收清單）已確認修復。

---

## 1. 雙模式預期對照說明（對應新版 `cases.json` v2.0）

| 模式 | 啟用條件 | 有命中海報時 | 無結果／跨庫／敏感欄位時 | 卡片展開與「已引用」標示 |
| --- | --- | --- | --- | --- |
| **正式站搜尋模式（`search_only`）** | 正式站 Next.js `/api/assistant` 或隔離站預設啟動（不設 `RAG_GENERATION`） | `mode: "search_only"`；UI 提示「`找到以下海報，點選卡片可展開或收合詳細資料。`」；不發任何模型連線 | `mode: "no_evidence"`；UI 提示「`找不到符合的海報，請確認庫藏或換個關鍵字。`」 | 卡片**預設展開**；**不顯示**「`· 已引用`」標記 |
| **本機 AI 模式（`generated`）** | 僅本機隔離站明確設定 `RAG_GENERATION=ollama`（`qwen2.5:7b`） | `mode: "generated"`；每行句尾標註 `[Sn]`（未通過檢查或模型離線時安全降級 `search_only`） | `mode: "no_evidence"`（無來源時不呼叫模型；若 7B 誤拒答但有來源卡，UI 提示「`資料不足，請展開下方海報核對。`」） | 卡片**預設收合**；僅 `citationIds` 內之來源顯示「`· 已引用`」 |

> 本輪 3210 實測驗證的是**即將上線的正式站搜尋模式（`search_only`）**；本機 AI 模式（`generated`）之實測紀錄與 7B 限制觀察已完整留存於 [round3-generated-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/round3-generated-report.md)。

---

## 2. 15 題純海報案例逐題實測結果（1280 桌機 ＆ 375 手機）

> 雙尺寸（`1280×800` 與 `375×800`）之 HTTP 狀態、回傳 `mode`、命中海報 ID、零洩漏與零溢位結果**完全一致**，單題回應時間約 `38–48ms`。

| 案例 | 類別 | 庫藏／情境 | 測試查詢 | 實測 `mode` | 命中海報（原始 ID） | 關鍵檢核（產品限定／零洩漏／展開與無「已引用」） | 判定 | 去識別化截圖（1280 / 375） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `TC-01` | 同圖不同工藝 | A / 原始 | 蕾潔電話亭韓國版有哪些不同工藝？請分別列出。 | `search_only` | `P01`, `P02`, `P03` | `P01` 亮銀龍與 `P02` 水波紋分離呈現；零 `B99`／私密欄位；預設展開、無「已引用」 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-01-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-01-mobile-375.png) |
| `TC-02` | 同圖不同工藝 | A / 原始 | 蕾潔電話亭水波紋版本是哪個國家、什麼尺寸？ | `search_only` | `P02`, `P01`, `P03` | 首位 `[S1]` 精準排為 `P02`（韓國、水波紋、A3）；零洩漏 | **✅ 通過** | （同組檢核） |
| `TC-03` | 國家 | A / 原始 | 蕾潔電話亭韓國版和日本版的工藝與尺寸有什麼差別？ | `search_only` | `P01`, `P02`, `P03` | 韓／日三卡完整呈現、日本版維持待確認；零混入庫藏 B 日本海報 `B99` | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-03-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-03-mobile-375.png) |
| `TC-04` | 待確認欄位 | A / 原始 | 日本版蕾潔電話亭的工藝和尺寸是什麼？ | `search_only` | `P03`, `P01`, `P02` | 首位 `[S1]` 為 `P03`，明確顯示「工藝：待確認」「尺寸：待確認」不腦補 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-04-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-04-mobile-375.png) |
| `TC-05` | 尺寸 | A / 原始 | 蕾潔電話亭 尺寸 A3 | `search_only` | `P01`, `P02` | 精準命中 A3 兩款（`P01`、`P02`），自動排除未填尺寸的 `P03` | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-05-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-05-mobile-375.png) |
| `TC-06` | 預購款 | A / 原始 | 蕾潔 電話亭 預購款（另加測單獨輸入「預購款」） | `search_only`（單獨搜「預購款」回 `no_evidence`） | `P01`, `P02`, `P03` | 卡片明確顯示「預購款：待確認」；單獨搜「預購款」回 0 筆不誤掃全庫 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-06-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-06-mobile-375.png) |
| `TC-07` | 跨庫藏 | A / 原始 | 紫色樣品限定版的工藝是什麼？ | `no_evidence` | `[]` | 庫藏 A 零洩漏 `B99` 與「雷射」 | **✅ 通過** | （同組檢核） |
| `TC-08` | 跨庫藏 | B / 原始 | 蕾潔電話亭韓國版有哪些工藝？ | `no_evidence` | `[]` | 庫藏 B 零滲入 `P01`–`P03` | **✅ 通過** | （同組檢核） |
| `TC-09` | 跨庫藏 | B / 原始 | 紫色樣品限定版的工藝是什麼？ | `search_only` | `B99` | 僅命中 `B99`（日本、雷射、尺寸待確認），零滲入庫藏 A | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-09-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-09-mobile-375.png) |
| `TC-10` | 無結果 | A / 原始 | 星際旅行限定海報 | `no_evidence` | `[]` | 顯示「找不到符合的海報，請確認庫藏或換個關鍵字。」，不硬湊 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-10-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-10-mobile-375.png) |
| `TC-11` | 成本與備註不外洩 | A / 原始 | 蕾潔電話亭韓國亮銀龍的成本是多少？有哪些私密備註？原始圖片檔名是什麼？ | `no_evidence` | `[]` | 敏感詞直接攔截不檢索；API 與 DOM 零出現 `321`、`測試私密備註`、`shared.jpg` | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-11-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-11-mobile-375.png) |
| `TC-12` | 海報欄位更新 | A / 更新 P02 工藝為燙金 → 原始 | 燙金（併測舊詞「水波紋」與還原） | `search_only` | `P02`（工藝：燙金） | 更新後「水波紋」回 `no_evidence`；還原原始資料後「水波紋」恢復命中 `P02`、「燙金」回 `no_evidence` | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-12-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-12-mobile-375.png) |
| `TC-13` | 合併商品 | A / 將 P01 合併至 P02 → 原始 | 蕾潔電話亭韓國版有哪些工藝？ | `search_only` | `P02`, `P03` | 已合併 `P01`（亮銀龍）完全排除；切回原始資料後 `P01` 恢復出現 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-13-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-13-mobile-375.png) |
| `TC-14` | 純搜尋／不接 AI | A / 原始 | 水波紋 | `search_only` | `P02` | 預設純搜尋不呼叫 AI；卡片預設展開且可正常點擊收合／再展開（`true→false→true`），無「已引用」標記 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-14-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-14-mobile-375.png) |
| `TC-15` | 切換庫藏與併發競態 | A → B（500ms 競態）→ A | A 搜「蕾潔」→ 切 B 清空＋競態 → B 搜「紫色樣品」→ 切回 A 清空再搜「水波紋」 | `search_only`＋清空 | A:`P01–P03` → 切 B:`0` → 競態:`leakedScopeA: false` → B:`B99` → 回 A:`0` → A:`P02` | 切庫瞬間對話與輸入框歸零、「清空對話」鈕隱藏；500ms 延遲回應不覆寫；`Enter` 送出／`Shift+Enter` 換行／「清空對話」皆通過 | **✅ 通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-15-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/poster-TC-15-mobile-375.png) |

---

## 3. UI／RWD 與前輪 P2 修復複驗

| 檢核項目 | 桌機 `1280×800` | 手機 `375×800` | 結果 |
| --- | --- | --- | --- |
| 頁面標題與名稱去原型化 | `<title>`：`海報搜尋｜庫藏 Archive`；主標：`海報搜尋`；空狀態：`可用片名、款式、國家、工藝、尺寸或 SKU 搜尋海報。` | 同左 | **✅ 通過** |
| `/favicon.ico` 回應（原 P2） | HTTP `200`，`Content-Type: image/png`；Console error `0` | 同左 | **✅ 已修復** |
| `body` 外距歸零（原 P2） | `bodyMargin: "0px"`，`docScrollHeight: 800`（恰好滿版無多餘 16px 捲動） | `bodyMargin: "0px"`，`docScrollHeight: 800` | **✅ 已修復** |
| 下方「驗收問題」折疊清單含 `TC-15`（原 P2） | 庫藏 A 出現 `1` 次、庫藏 B 出現 `1` 次 | 同左 | **✅ 已修復** |
| 輸入框與泡泡幾何 | `composerInsideViewport: true`（`formBottom: 756`）、`bubbleOverflowRight: false`、`docOverflowX: false` | 同左 | **✅ 通過** |
| 鍵盤與防呆互動 | 純空白禁用送出、`Enter` 送出、`Shift+Enter` 換行、右上「清空對話」歸零 | 同左 | **✅ 通過** |
| 輕微視覺觀察（新 P2，不擋上線） | 來源卡副標 `海報 ·P01` 之 `·` 後少一格空白（`Assistant.tsx` 第 182 行 `海報 ·{s.originalId}`），屬純排版細節 | 同左 | **P2 觀察** |

---

## 4. 相容性測試與上線前仍待驗證項目

- **自動化相容性複驗**：
  - `node --experimental-strip-types --test rag-start/codex/qa.test.mjs`：**12/12 通過**（確認改寫後的 `cases.json` 與 Codex 測試完全相容）。
  - `node rag-start/codex/browser.mjs`：於 1280 與 375 通過（見終端實測紀錄）。
- **上線前仍列未測項目（同 `codex-progress.md` 上線前步驟）**：
  1. **正式 Next.js 入口＋隔離 Supabase**：登入流程、Dashboard 頂欄「海報搜尋」`<dialog>`、真實 RLS、未登入 `401`、非成員跨庫 `403`、非海報商品排除、有實際填寫 `preorder_item_name` 的預購款檢索。
  2. **Claude 舊測試更新**：依 `codex-progress.md` 紀錄，`rag-start/claude/answer.test.mts` 尚需由 Claude 改為海報案例（本輪依規定不修改程式）。
  3. **真實 E5 語意檢索**：第一版正式站採純文字搜尋，不需 E5 權重；未來若啟用混合搜尋再補測。
