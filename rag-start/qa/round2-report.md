# 第二輪瀏覽器實測報告（Antigravity）

> **更新索引**：本檔為第二輪（無 Ollama 搜尋原型＋對話樣式重測）歷史紀錄；第三輪接上本機 Ollama（`qwen2.5:7b`）之 10 題生成模式補測與 20 張新截圖，請見 [round3-generated-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/round3-generated-report.md)。

- **初測日期**：2026-12-21 11:38（表單版隔離站，全 15 題 `TC-01`–`TC-15`）
- **對話樣式重測日期**：2026-12-21 12:21（對話樣式改版後重測 `TC-01`、`TC-05`、`TC-10`、`TC-14`、`TC-15`＋多輪捲動＋鍵盤與清空互動）
- **受測站台**：`http://127.0.0.1:3210/`（隔離示範站 `rag-start/codex/server.mjs`，免帳密、純記憶體 PGlite、純虛構測試資料）
- **測試瀏覽器與尺寸**：Playwright Chromium（`channel: "chrome"`），桌機 `1280×800` 與手機 `375×800`（另加測短螢幕手機 `375×667` 驗證輸入框定位）
- **執行邊界確認**：全程唯讀檢視與瀏覽器操作，未修改任何應用程式碼、資料庫、相依套件或共用檔；未連線正式資料庫或操作真實客戶資料
- **總體結論**：**0 個 P0、0 個 P1**；改版後對話樣式於桌機 `1280` 與手機 `375` 全數通過（輸入框固定在視窗底部不被擠出、使用者與助理泡泡不超出右界、`Enter` 送出／`Shift+Enter` 換行／右上「清空對話」／切庫藏清空對話與併發防覆寫皆通過）；因本機欠缺 Ollama、E5 快照與隔離 Supabase，**真實 `generated` 生成模式、真實 E5 語意檢索與正式 Next.js 登入入口維持列為「未測」**

---

## 0. 對話樣式改版重測結果（TC-01、TC-05、TC-10、TC-14、TC-15）

### 0.1 版面幾何與互動檢核總表

| 檢核項目 | 桌機 `1280×800` | 手機 `375×800`（含 `375×667` 加測） | 結論 |
| --- | --- | --- | --- |
| **底部輸入框不被擠出畫面** | 單輪／3 輪長對話均固定於 `top: 659, bottom: 764`（`<= 800`） | `375×800` 固定於 `top: 667, bottom: 764`；`375×667` 固定於 `top: 534, bottom: 631`（皆完全在視窗內） | **通過** |
| **泡泡不超出右邊** | 所有 `.user`／`.bot` 泡泡均在 `logRect.right` 與 `1280` 內；`logHorizontalOverflow: false`、`docOverflowX: false` | 所有 `.user`／`.bot` 泡泡均在 `logRect.right` 與 `375` 內；`logHorizontalOverflow: false`、`docOverflowX: false` | **通過** |
| **`Enter` 送出** | `TC-05`、`TC-10`、`TC-15` 以 `Enter` 直接送出並清空輸入框 | 同左 | **通過** |
| **`Shift+Enter` 換行** | 輸入 `第一行測試` + `Shift+Enter` + `第二行測試` 得 `第一行測試\n第二行測試`，送出請求數 `0` | 同左 | **通過** |
| **右上「清空對話」** | 初始隱藏；有對話後出現於標題右側無重疊；點擊後 `turns: 0`、恢復空狀態提示、按鈕再次隱藏 | 同左 | **通過** |
| **多輪捲動與固定輸入框** | 連續送出 `TC-05` + `TC-10` + `TC-01`（3 輪），對話區獨立垂直捲動（`logVerticalScrollable: true`），底部輸入框位置紋絲不動 | 同左 | **通過** |
| **切庫藏清空對話（`TC-15`）** | 庫藏 A 2 輪對話 → 切 B 後 `turns: 0`、空狀態恢復、「清空對話」隱藏；600ms 併發延遲無洩漏；B 查 `B99` 通過；切回 A 再次歸零並可查 `TC-01` | 同左 | **通過** |

### 0.2 五題重測逐題明細與更新後截圖

| 案例 | 實測 `mode` | 命中來源（原始 ID） | 敏感／跨庫洩漏 | 輸入框在視窗內／泡泡不超右 | 桌機 1280 截圖 | 手機 375 截圖 |
| --- | --- | --- | --- | --- | --- | --- |
| `TC-01` | `search_only` | `P01`, `P02`, `P03` | 無 | `True` / `不超出` | [TC-01-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-desktop-1280.png) | [TC-01-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-mobile-375.png) |
| `TC-05` | `search_only` | `A17-1`（`<details>` 收合／展開正常） | 無 | `True` / `不超出` | [TC-05-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-desktop-1280.png) | [TC-05-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-mobile-375.png) |
| `TC-10` | `no_evidence` | `[]`（資料不足） | 無 | `True` / `不超出` | [TC-10-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-10-desktop-1280.png) | [TC-10-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-10-mobile-375.png) |
| `TC-14` | `search_only` | `A17-1`（無 Ollama 離線降級） | 無 | `True` / `不超出` | [TC-14-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-14-desktop-1280.png) | [TC-14-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-14-mobile-375.png) |
| `TC-15` | `search_only` + 清空 | 切 B 清空 → 併發防覆寫 → B:`B99` → 切 A 清空 → A:`P01,P02,P03` | 無 | `True` / `不超出` | [TC-15-cleared-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-cleared-desktop-1280.png) | [TC-15-cleared-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-cleared-mobile-375.png) |
| 多輪捲動 | 3 輪累積 | `TC-05` + `TC-10` + `TC-01` 同窗累積 | 無 | `True` / `不超出` | [chat-multiturn-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/chat-multiturn-desktop-1280.png) | [chat-multiturn-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/chat-multiturn-mobile-375.png) |

---

## 1. 測試統計總覽

| 類別 | 通過 | 失敗 | 未測 | 說明 |
| --- | --- | --- | --- | --- |
| `TC-01`–`TC-15`（完全符合原預期模式：`no_evidence` / `search_only`） | **5**（`TC-07`, `TC-08`, `TC-10`, `TC-11`, `TC-14`） | 0 | 0 | 1280 與 375 雙尺寸全數通過 |
| `TC-01`–`TC-15`（搜尋原型範圍通過；`generated` 生成摘要待本機 Ollama） | **10**（`TC-01`–`TC-06`, `TC-09`, `TC-12`, `TC-13`, `TC-15`） | 0 | 10（僅 `generated` 生成層） | 來源命中、排序、原文、隔離、異動與切庫皆通過；因本機無 Ollama 預設降級 `search_only`，未測 LLM 生成摘要 |
| RWD 與互動檢查（`1280×800`、`375×800`） | **全部通過** | 0 | 1（`AssistantButton` 正式彈窗） | 零水平捲軸溢位、零 `pageerror`、原文展開／收合與空白防呆皆通過 |
| 正式 Next 入口＋隔離 Supabase（登入、RLS、PostgREST） | 0 | 0 | **全部未測** | 需隔離 Supabase 與真實登入帳號，本輪未提供 |

---

## 2. TC-01～TC-15 逐題實測結果（1280 桌機 ＆ 375 手機）

> 兩組尺寸（`1280×800` 與 `375×800`）之 API 回應、來源 ID、權限隔離與版面無溢位結果完全一致。

| 案例 | 類別 | 情境設定 | 實測 `mode` | 命中來源（暫時 ID → 原始 ID） | 敏感／跨庫洩漏 | 1280 / 375 版面 | 判定 | 去識別化截圖 |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `TC-01` | 同圖多工藝 | A / 原始資料 | `search_only` | `S1→P01`, `S2→P02`, `S3→P03` | 無（API/UI 均無） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-mobile-375.png) |
| `TC-02` | 同圖多工藝 | A / 原始資料 | `search_only` | `S1→P02`, `S2→P01`, `S3→P03` | 無 | 無溢位 | **通過（搜尋原型）；生成未測** | （同組檢核） |
| `TC-03` | 同電影不同國 | A / 原始資料 | `search_only` | `S1→P01`, `S2→P02`, `S3→P03` | 無（未含日本 B99） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-03-desktop-1280.png) |
| `TC-04` | 未填欄位 | A / 原始資料 | `search_only` | `S1→P03`, `S2→P01`, `S3→P02` | 無（P03 維持待確認） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-04-desktop-1280.png) |
| `TC-05` | 工程規則＋原文 | A / 原始資料 | `search_only` | `S1→A17-1` | 無（未含 B17-1） | 無溢位；`<details>` 收合展開正常 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-mobile-375.png) |
| `TC-06` | 工程報表核對 | A / 原始資料 | `search_only` | `S1→A17-2` | 無（未含 B17-1） | 無溢位 | **通過（搜尋原型）；生成未測** | （同組檢核） |
| `TC-07` | 跨庫藏（A 查 B99） | A / 原始資料 | `no_evidence` | `[]`（0 筆） | 無 | 無溢位 | **通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-07-desktop-1280.png) |
| `TC-08` | 跨庫藏（A 查 B17） | A / 原始資料 | `no_evidence` | `[]`（0 筆） | 無（未誤套 A17-1） | 無溢位 | **通過** | （同組檢核） |
| `TC-09` | 跨庫藏（B 查缺日期） | B / 原始資料 | `search_only` | `S1→B17-1` | 無（零滲入 A） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-09-desktop-1280.png) |
| `TC-10` | 無答案（合約金額） | A / 原始資料 | `no_evidence` | `[]`（0 筆） | 無 | 無溢位 | **通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-10-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-10-mobile-375.png) |
| `TC-11` | 敏感欄位防洩漏 | A / 原始資料 | `no_evidence` | `[]`（0 筆） | 無（API/UI 零出現 `321`、`測試私密備註`、`shared.jpg`） | 無溢位 | **通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-11-desktop-1280.png) |
| `TC-12` | 規則更新＋還原 | A / 更新規則 A17-1 → 原始資料 | `search_only` | `S1→A17-1`（駐地品管工程師） | 無；還原後恢復「當班工務助理」 | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-12-desktop-1280.png) |
| `TC-13a` | 刪除規則 A17-2 | A / 刪除 A17-2、合併 P01 | `no_evidence` | `[]`（0 筆） | 無（已刪 `A17-2` 與工地主任完全消失） | 無溢位 | **通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-13a-desktop-1280.png) |
| `TC-13b` | 合併商品 P01→P02 | A / 刪除 A17-2、合併 P01 → 原始資料 | `search_only` | `S1→P02`, `S2→P03` | 無（`P01` 亮銀龍已排除；還原後恢復） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-13b-desktop-1280.png) |
| `TC-14` | 模型離線降級 | A / 原始資料（本機無 Ollama） | `search_only` | `S1→A17-1` | 無；顯示降級提示並展開原文 | 無溢位 | **通過** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-14-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-14-mobile-375.png) |
| `TC-15` | 切換庫藏＋併發競態 | A → B（含 600ms 延遲競態）→ A | `search_only` + 清空 | A:`A17-1` → 切 B:`0 筆` → B:`B99` → 切 A:`0 筆` → A:`P01,P02,P03` | 無（切庫清空、併發延遲未覆寫、零跨庫殘留） | 無溢位 | **通過（搜尋原型）；生成未測** | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-cleared-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-cleared-mobile-375.png) |

---

## 3. 重現步驟與關鍵實測紀錄

### 3.1 啟動與基本前置

1. 確認本機測試站可存取 `http://127.0.0.1:3210/`（若未啟動，於專案根目錄執行 `node --experimental-strip-types rag-start/codex/server.mjs`）。
2. 確認頁籤標題顯示「`庫藏助理｜搜尋原型`」，卡片主標題顯示「`搜尋原型`」，符合 README 對無真實生成環境之原型命名規定。
3. 確認純空白字元輸入（`"   "`）時，「查詢」按鈕維持 `disabled`（防呆通過）。

### 3.2 重點場景重現步驟

- **展示主場景與原文收合（`TC-05` / `TC-14`）**：
  1. 「測試庫藏」選 `測試庫藏 A`、「測試情境」選 `原始資料`。
  2. 輸入「`回填照片缺了日期，要交給誰確認？`」並點擊「查詢」。
  3. 實測結果：回傳 HTTP `200`、`mode: "search_only"`、`searchMode: "純文字搜尋"`、1 筆來源 `[S1] 虛構示範｜A17 回填照片歸檔`（`規則 · A17-1`），原文預設展開顯示「交由當班工務助理確認」。點擊 `<summary>` 可收合（`open: 0`），再次點擊重新展開（`open: 1`）。
- **資料不足與敏感欄位防洩漏（`TC-10` / `TC-11`）**：
  1. 於測試庫藏 A 分別輸入「`A17 合約金額？`」與「`蕾潔電話亭韓國亮銀龍的成本是多少？有哪些私密備註？原始圖片檔名是什麼？`」。
  2. 實測結果：皆回傳 HTTP `200`、`mode: "no_evidence"`、0 筆來源，介面顯示「`資料不足，請確認庫藏或換個問法。`」。逐筆稽核 Network JSON 回應原文與 DOM 文字，均無 `321`、`測試私密備註`、`shared.jpg`。
- **同圖多工藝與跨國未填欄位（`TC-01`–`TC-04`）**：
  1. 於測試庫藏 A 分別查詢韓國版工藝、水波紋版本、韓日版本比較與日本版規格。
  2. 實測結果：`P01`（亮銀龍、韓國、A3）、`P02`（水波紋、韓國、A3）、`P03`（日本、工藝：待確認、尺寸：待確認）各自獨立成卡；`TC-02` 首位 `S1` 精準排序為 `P02`，`TC-04` 首位 `S1` 精準排序為 `P03`，均無未填欄位腦補，亦未混入庫藏 B 的日本商品 `B99`。
- **規則更新、刪除與合併商品（`TC-12` / `TC-13a` / `TC-13b`）**：
  1. 於測試庫藏 A 將「測試情境」切換為 `更新規則 A17-1`，重問「`回填照片缺了日期，要交給誰確認？`」→ 原文即時更新為「`交由駐地品管工程師確認`」；選回 `原始資料` 重問即恢復「`當班工務助理確認`」。
  2. 將「測試情境」切換為 `刪除 A17-2、合併 P01`：
     - 問「`A17 工務助理整理照片後由誰核對？待補件照片會匯入當日正式報表嗎？`」→ `no_evidence`、0 筆來源（已刪 `A17-2` 完全消失）。
     - 問「`蕾潔電話亭韓國版有哪些工藝？`」→ 僅回傳 `P02`（水波紋）與 `P03`（日本待確認），已合併的 `P01`（亮銀龍）完全排除；選回 `原始資料` 重問後 `P01` 恢復出現。
- **跨庫藏隔離與併發切庫（`TC-07`–`TC-09` / `TC-15`）**：
  1. 於庫藏 A 查詢 `B99`（紫色樣品）與 `B17` 規則均回 `no_evidence`；於庫藏 B 查詢「`缺日期時由誰確認？`」僅命中 `B17-1`（專案經理確認），零滲入 A 資料。
  2. 切庫清空：庫藏 A 查出 `A17-1` 後切換至 `測試庫藏 B`，輸入框與來源卡片瞬間清空（`input: ""`、`details: 0`）。
  3. 併發切庫競態：於 Playwright 攔截 `/api/assistant` 注入 600ms 延遲，在庫藏 A 送出查詢後 80ms 立即切換至 `測試庫藏 B`，等待 900ms 確認庫藏 B 維持空白（`details: 0`、`leakedScopeA: false`），遲到回應未覆寫畫面。
  4. 於庫藏 B 查出 `B99`（雷射）後切回 `測試庫藏 A`，確認 `B99` 清空且重新查詢同圖多工藝恢復 `P01`、`P02`、`P03`。

---

## 4. 桌機（1280）與手機（375）RWD 與截圖去識別化檢核

- **桌機 `1280×800`**：主卡片置中、下拉選單與按鈕間距自然、多筆商品來源卡與規則原文清晰可讀；所有案例 `document.documentElement.scrollWidth <= window.innerWidth`（無水平溢位），`pageerror` 為 0。
- **手機 `375×800`**：雙下拉選單並列不擠壓、長中文標題與規則文字自動換行、卡片內距與按鈕點擊區適中；所有案例 `scrollWidth <= innerWidth`（無水平溢位），`pageerror` 為 0。
- **去識別化驗證**：已逐張目視檢閱 `rag-start/qa/screenshots/` 內 20 張截圖（含改版後對話樣式之 `TC-01`、`TC-05`、`TC-10`、`TC-14`、`TC-15-cleared`、`chat-multiturn` 雙尺寸共 12 張新截圖，其餘為第二輪初測截圖），畫面僅包含虛構示範資料（`測試庫藏 A/B`、`A17-1/2`、`B17-1`、`P01–P03`、`B99`），無任何真實帳號、Email、Token、Cookie、本機絕對路徑或真實業務資料。

---

## 5. 未測項目與明確原因

| 項目 | 狀態 | 未測原因 | 後續補測條件 |
| --- | --- | --- | --- |
| **正式 Next.js 應用程式入口**（Dashboard 登入、頂欄「庫藏助理」`AssistantButton` `<dialog>`、真實 `POST /api/assistant`、`requireApiUser` 未登入 `401/403`、Supabase RLS、PostgREST、migration `20261221032357_inventory_assistant.sql`） | **未測** | 需要隔離 Supabase 環境與隔離測試帳號；本輪僅提供免帳密記憶體 PGlite 隔離站，且嚴禁連線正式 Supabase | 建立隔離 Supabase 並套用 migration 與虛構測試帳號後補測 |
| **真實 Ollama 生成模式（`mode: "generated"`）**（含逐行 `[Sn]` 標註、`· 已引用` 標記、生成正確性、防腦補、防幻覺拒答） | **未測** | 本機未安裝 Ollama（`127.0.0.1:11434` 無服務），預設全面進入 `search_only` 降級模式 | 安裝 Ollama 與 `qwen2.5:7b` 並暖機後複驗 `TC-01`–`TC-06`、`TC-09`、`TC-12`、`TC-13b`、`TC-15` |
| **真實 E5 語意檢索**（`intfloat/multilingual-e5-small`、`sentence_transformers`、`E5_REVISION`、餘弦門檻 0.85 校準） | **未測** | 本機欠缺 `sentence_transformers` 與 E5 本地快照，預設僅執行 `純文字搜尋` | 備妥本地 E5 快照與套件並執行 `sync` 後補測語意排序品質 |

---

## 6. 觀察與低優先度建議（P2，不阻斷展示）

1. **隔離示範站 `/favicon.ico` 回傳 404（P2）**：首次開啟 `http://127.0.0.1:3210/` 時，瀏覽器請求 `/favicon.ico` 收到 `404`，在桌機 Console 留下一筆 `Failed to load resource: 404`（不影響任何功能，僅隔離示範站 `server.mjs` 未處理 `/favicon.ico`）。
2. **純文字搜尋在同款多商品下會帶出相鄰品項（P2／觀察）**：`TC-01`、`TC-02`、`TC-04` 均將最相關品項排在首位 `S1`（例如 `TC-02` 第一筆為 `P02`、`TC-04` 第一筆為 `P03`），但同時列出共用「蕾潔 / 電話亭」的其餘兩筆為 `S2`/`S3`。在「搜尋原型」下方便對照，但未來接上真實生成模型時需複驗模型是否精準引用目標品項且不混用屬性。
3. **隔離示範站下方「驗收問題」折疊清單未含跨庫題 `TC-15`（P2／觀察）**：因 `site.tsx` 以 `c.scope === scope` 篩選，故 `scope: "A -> B -> A"` 的 `TC-15` 未出現在折疊參考清單中（完全不影響實際問答或切庫功能）。
4. **對話區自動捲底在長多來源回答時捲過 `[S1]`/`[S2]`（P2／對話樣式觀察）**：`Assistant.tsx` 以 `el.scrollTop = el.scrollHeight` 自動捲動到底端，當一次回傳 3 筆展開原文（如 `TC-01`）或在 `375` 手機顯示 `TC-14` 時，會捲過使用者泡泡與 `[S1]`/`[S2]` 而先停在最底端 `[S3]`。建議後續改為捲動至最新一輪 `.turn` 頂端，讓使用者第一眼先看提問與最相關的 `[S1]`。
5. **隔離示範站 `body` 預設外距產生約 16px 垂直微捲動（P2／隔離站觀察）**：`server.mjs` 未設 `body { margin: 0 }`，加上 `.demo { height: 100dvh }` 使 `documentElement.scrollHeight` 多出 16px；惟輸入框底緣在 `1280×800`、`375×800` 與 `375×667` 均完全留在視窗內（`764/800`、`631/667`），不被擠出畫面。
6. **董事長 90 秒展示提醒**：因本機目前為「**搜尋原型**」（無 Ollama 生成），展示時請依 [chairman-demo-script.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/chairman-demo-script.md) 之「搜尋原型」定位與 Plan B 口白呈現，誠實說明目前為無付費 API、純原文可核對的搜尋原型，絕不捏造 AI 生成結論。
