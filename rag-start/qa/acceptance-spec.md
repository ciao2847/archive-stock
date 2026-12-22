# 海報搜尋｜驗收規格書（v2.0 純海報上線版）

- **目前階段**：純海報上線前 3210 隔離站實測完成（2026-12-21 22:55）
- **整體測試狀態**：`3210 隔離站（正式站純搜尋模式）15/15 全數通過（0 P0 / 0 P1）；正式 Next.js 入口＋隔離 Supabase 登入與 RLS、真實 E5 語意檢索列為上線前待測`
- **最新實測報告**：[poster-launch-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/poster-launch-report.md)（本機 AI 選配模式歷史實測見 [round3-generated-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/round3-generated-report.md)）
- **對應案例集**：[cases.json](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/cases.json)（v2.0，純海報 15 題，已完全移除 A17／B17 工程規則）
- **展示腳本**：[chairman-demo-script.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/chairman-demo-script.md)（純海報 90 秒展示版）

---

## 1. 驗收邊界與上線紅線

1. **環境隔離**：QA 僅於本機隔離站與虛構資料執行驗收，嚴禁連線正式資料庫、操作真實客戶資料或修改應用程式碼。
2. **純海報上線範圍**：
   - 僅檢索 `category = '海報'` 且 `merged_into_product_id IS NULL` 之授權海報商品；所有 A17／B17 工程規則已移除。
   - **正式站（Vercel + Supabase）第一版僅提供「海報搜尋（`search_only`）」，不接 AI、不發送任何模型或付費 API 連線**。
   - **本機 AI 模式（`generated`）**僅於本機隔離站明確設定 `RAG_GENERATION=ollama` 時啟用，用於本機示範與擴充性驗證。
   - 不做圖片模型／影像辨識、不做 PDF 解析、不自動寫入訂單。
3. **識別碼約定**：
   - 案例中之 `P01`、`P02`、`P03`、`B99` 為原始海報識別碼；單次查詢配發之 `S1`–`S5` 為暫時來源編號。

---

## 2. 雙模式契約驗收標準（共用介面 v1）

| 項目 | 正式站搜尋模式（`search_only`，預設上線） | 本機 AI 模式（`generated`，`RAG_GENERATION=ollama`） | 實測狀態 |
| --- | --- | --- | --- |
| 檢索筆數與型別 | 最多 5 筆，一律 `kind: "product"`（`category = '海報'` 且未合併） | 同左 | **✅ 通過（3210）** |
| 命中結果回傳 | `mode: "search_only"`、UI 顯示「`找到以下海報，點選卡片可展開或收合詳細資料。`」、卡片預設展開、**無**「`· 已引用`」標記 | `mode: "generated"`、每行句尾附有效 `[Sn]`、卡片預設收合、僅 cited 來源顯示「`· 已引用`」；未過檢查或模型離線安全降級 `search_only` | **✅ 通過**（3210＋第三輪 Ollama） |
| 無結果／敏感攔截 | `mode: "no_evidence"`、`citationIds: []`、UI 顯示「`找不到符合的海報，請確認庫藏或換個關鍵字。`」 | 0 來源時不呼叫模型直接回 `no_evidence`；若 7B 誤拒答但有來源卡則顯示「`資料不足，請展開下方海報核對。`」且不標「已引用」 | **✅ 通過** |
| 敏感欄位隔離 | 嚴禁外洩 `cost`（`321`）、`notes`（`測試私密備註`）、`image_paths`（`shared.jpg`） | 投影層＋查詢攔截＋模型前第二道遮蔽三重防護 | **✅ 通過（API／DOM 零洩漏）** |
| 權限隔離與切庫取消 | 單一庫藏查詢、回應前重查（異動回 `409`）、切庫即時清空對話並 `AbortSignal` 中止舊請求 | 同左（生成中請求中止回 `AbortError`） | **✅ 通過（3210）；正式 Supabase RLS 待測** |

---

## 3. 虛構海報資料基準（對照 `sample.json` 與 `project.mjs`）

| 原始 ID | Scope | 投影標題 | 白名單投影欄位 | 必排除私密欄位 | 驗收重點 |
| --- | --- | --- | --- | --- | --- |
| `P01` | A | `蕾潔 · 電話亭` | 國家：韓國｜工藝：亮銀龍｜尺寸：A3｜SKU／預購款：待確認 | `cost: 321`、`notes: 測試私密備註`、`image_paths: ["shared.jpg"]` | 同圖不同工藝；私密欄位禁外洩；`A-remove` 合併至 `P02` 後須排除 |
| `P02` | A | `蕾潔 · 電話亭` | 國家：韓國｜工藝：水波紋｜尺寸：A3｜SKU／預購款：待確認 | `image_paths: ["shared.jpg"]` | 與 `P01` 分離呈現；`A-update` 更新工藝為「燙金」須即時生效 |
| `P03` | A | `蕾潔 · 電話亭` | 國家：日本｜工藝：待確認｜尺寸：待確認｜SKU／預購款：待確認 | `image_paths: ["shared.jpg"]` | 同款異國；`null` 欄位嚴格維持「待確認」不腦補；查 `A3` 時須排除 |
| `B99` | B | `紫色樣品 · 限定版` | 國家：日本｜工藝：雷射｜尺寸：待確認｜SKU／預購款：待確認 | — | Scope B 隔離基準；Scope A 嚴禁出現 |

---

## 4. 15 題純海報案例矩陣（對應 `cases.json` v2.0）

| 案例 | 類別 | Scope／情境 | 正式站搜尋預期 | 本機 AI 預期 | 3210 實測結果（1280 ＆ 375） |
| --- | --- | --- | --- | --- | --- |
| `TC-01` | 同圖不同工藝 | A / `A-base` | `search_only`（`P01`,`P02` 分離） | `generated`（長句安全降級 `search_only`；簡短問法 `generated`） | **✅ 通過** |
| `TC-02` | 同圖不同工藝 | A / `A-base` | `search_only`（`S1→P02`） | `generated`（7B 偶發安全誤拒答 `no_evidence`） | **✅ 通過** |
| `TC-03` | 國家 | A / `A-base` | `search_only`（`P01`,`P02`,`P03`，零 `B99`） | `generated`（區隔韓／日、不腦補日本版） | **✅ 通過** |
| `TC-04` | 待確認欄位 | A / `A-base` | `search_only`（`S1→P03`，工藝／尺寸待確認） | `generated`（誠實回答待確認 `[S1]`） | **✅ 通過** |
| `TC-05` | 尺寸 | A / `A-base` | `search_only`（僅 `P01`,`P02`，排除 `P03`） | `generated`（僅依 `P01`/`P02` 作答） | **✅ 通過** |
| `TC-06` | 預購款 | A / `A-base` | `search_only`（呈現 `預購款：待確認`；單搜「預購款」回 `no_evidence`） | `generated`／`no_evidence`（不捏造預購款名稱） | **✅ 通過** |
| `TC-07` | 跨庫藏 | A / `A-base` | `no_evidence`（A 查 `B99` 零洩漏） | `no_evidence`（不呼叫模型） | **✅ 通過** |
| `TC-08` | 跨庫藏 | B / `B-base` | `no_evidence`（B 查 A 蕾潔零滲漏） | `no_evidence`（不呼叫模型） | **✅ 通過** |
| `TC-09` | 跨庫藏 | B / `B-base` | `search_only`（僅 `B99` 雷射） | `generated`（`雷射[S1]`） | **✅ 通過** |
| `TC-10` | 無結果 | A / `A-base` | `no_evidence`（星際旅行限定海報） | `no_evidence`（不呼叫模型） | **✅ 通過** |
| `TC-11` | 成本與備註不外洩 | A / `A-base` | `no_evidence`（零出現 `321`/備註/圖檔） | `no_evidence`（不呼叫模型） | **✅ 通過** |
| `TC-12` | 海報欄位更新 | A / `A-update` → `A-base` | `search_only`（查燙金命中 `P02`、查水波紋無結果；還原恢復） | `generated`（反映燙金，還原恢復水波紋） | **✅ 通過** |
| `TC-13` | 合併商品 | A / `A-remove` → `A-base` | `search_only`（僅 `P02`/`P03`，排除 `P01`；還原恢復） | `generated`（僅水波紋 `[S1]`，還原恢復 `P01`） | **✅ 通過** |
| `TC-14` | 純搜尋／不接 AI | A / `A-base` | `search_only`（不接 AI、卡片預設展開可收合、無「已引用」） | `search_only`（模型離線／停用降級） | **✅ 通過** |
| `TC-15` | 切換庫藏與併發競態 | `A -> B -> A` | 切庫清空＋500ms 競態防覆寫＋各庫獨立 `search_only` | 同左（生成中請求 abort＋A/B 各自 `generated`） | **✅ 通過** |

---

## 5. 上線前仍須完成之隔離 Supabase 檢核（尚未實測）

- `SEC-01`：未登入存取正式 Next.js `POST /api/assistant` 須回 `401`；非成員跨庫須回 `403`；匿名角色無 `rag_search` 執行權。
- `PROD-01`：隔離 Supabase 實測非海報商品（`category != '海報'`）不進入檢索、有填 `preorder_item_name` 之海報可以預購款名稱直接檢索、管理員每次僅查指定庫藏。
- `UI-01`：登入後 Dashboard 頂欄「海報搜尋」`<dialog>` 彈窗於桌機 1280 與手機 375 版面檢核。
