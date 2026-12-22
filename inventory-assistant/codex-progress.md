# M6 分工準備｜交接

已建立三方任務書、共同契約、9 類頁面與 27 個候選問題、虛構試料及獨立推薦基準。第一輪資料盤點、跨領域 API、Claude 排序整合、瀏覽器按鈕及第三輪預測評估尚未執行。此工作包與現行網站互相獨立。

- 入口為 codex/recommend.ts 的 recommend(input, rank?)。建議依當前頁面、最近意圖、已選對象及查無結果狀態排序；先後兩次檢查候選範圍，濾掉原題和重複題目。權限與可用清單必須由伺服器重新核實。目前是規則基準，未使用真實歷史或量測預測命中率。
- node --experimental-strip-types --test inventory-assistant/codex/*.test.mjs 通過 15/15（推薦 12、試料 3），node_modules/.bin/eslint inventory-assistant 和 npm run typecheck 通過。僅測規則與虛構試料，不代表真正 RLS 或 API 已驗收。
- 只寫 inventory-assistant/。未讀 .env.local、未啟動分類腳本、未連正式庫、未部署。根據工作區已有的全品類 migration 與採購文件規劃，實際資料庫套用狀態未知。

## M6 第一輪完成｜2026-12-22

以上為開工前紀錄。第一輪已完成隔離核心、資料盤點與測試，等待第二輪通知。只寫 inventory-assistant/codex/ 及本文件。沒有更動現有網站、共用契約、試料、Claude、QA 或 migration。未讀 .env.local、未連正式庫、未呼叫模型、未執行補標、未提交、推送或部署。

### 交接入口

- codex/data-map.md 列出各業務來源、關聯、RLS、投影、缺口與測法。
- codex/session.ts 的 conversation(reader, clock?, rank?) 只供伺服器使用。每個登入對話獨立建立。run(page) 取得一般推薦，run(page, undefined, reference) 重驗已選物件取得頁面推薦。run(page, plan, reference?, offset?) 接手寫 ready Plan。explicit 第一詞為精確對象，可支援的商品問題再附分類。selected 需最新引用，none 用於一般題。offset 為 20 的倍數。clear() 立即失效引用並忽略晚到結果。第二輪需由路由綁定工作階段、取消底層請求，不能把 Reader 或授權集合交給瀏覽器。
- codex/report.ts 定義 24 個有隔離處理器的 action，資料不全再停用。product.variants、finance.period、finance.unsettled 關閉。未接真實資料的 action 均未在網站啟用。codex/procurement.ts 的 batches 僅接受已核准的使用者 RPC。codex/isolated.mjs 提供虛構 PGlite reader，禁止接到正式站。
- 建議由 recommend 先過濾再排序，只送固定 action 與 question。點擊重新執行 Plan 並重新授權。客人序號只供試料消歧，實際需經核准的安全提示。選擇與訂單引用為隨機值，五分鐘失效，成功查詢後輪替。三題不足時少顯示。未使用真人行為，沒有 Hit@3 測量。
- 虛構驗算結果為客人甲餘額 120 元、未包 4 件。T1 本批可叫 3 件，未付 2 件，前批 OLD-01 共 6 件。星海來信庫存為 5 張與 2 個。上期營收、飯製、儲位、當日訂單另用擴充試料驗證。

### 第一輪本機驗證

- node --experimental-strip-types --test inventory-assistant/codex/*.test.mjs 通過 29/29。包括同名選擇、客人跨單追問、RLS 隔離、撤權與過期、切庫重返、拒絕多餘欄位、付款、批次、快照、完整統計與推薦點擊。
- node --experimental-strip-types --test inventory-assistant/codex/*.test.mjs search-upgrade/codex/query.test.mjs tests/claim-procurement-db.test.mts tests/packing-paid-orders.test.mts tests/packing-addons-db.test.mts 通過 50/50，包含上列 29 項。
- npm run typecheck 與 node_modules/.bin/eslint inventory-assistant/codex 通過。
- 未測真實 Supabase 登入、實際 RLS 與欄位授權、正式轉單金額、網站/API、瀏覽器、Claude 解析與排序、QA 獨立命中率。原網站仍是既有商品搜尋。第二輪才接入網站與隔離站，第一輪沒有啟動新網址。

## M6 第二輪｜2026-12-22（Codex 整合，Claude 接續收尾）

Codex 已完成整合，進行到 API 權限補測時額度用完。使用者要求 Claude 接續。Claude 沒有改 Codex 已寫好的程式，只新增 `codex/api.mjs`、跑完全部驗證，並寫下這段交接。

### 本機隔離站

- 啟動（專案根目錄）：`node --experimental-strip-types inventory-assistant/codex/server.mjs`
- 網址：http://127.0.0.1:3216/ 。只接受這個 Host 與 Origin。免登入，使用虛構試料，不連正式庫。
- 上方選單：
  - **測試庫藏**：A／B。
  - **測試帳號**：一般、viewer、staff、匿名、未登入。
  - **測試情境**：
    - 基準與隱私
    - 飯製、儲位與別名
    - 包貨與加購
    - 入帳與快照
    - 配單轉單
    - 25 種商品
    - 今日訂單
    - 延遲 500 ms
    - 查詢中撤權
  - **目前頁面**：9 頁。
  - **頁面選取**：C1、O2、T1、R1、W1、P1 等。
- 可以這樣操作：
  - 問「小晴買過哪些商品？」→ 選「客人 1」→ 點「他的付款進度如何？」。應回未付 120 元。
  - 接著問「他還有哪幾筆沒寄？」。應回未包 4。
  - 問「T1 本批可叫貨多少件？」→「上一批呢？」。上一批應出現 OLD-01。
  - 切到角色頁並選 R1，第一個建議是「這個角色有哪些商品？」。
  - 切到「飯製、儲位與別名」情境，問「飯制目前有幾種在庫」。應回 4 張、3 個，分開計算。
  - 在延遲情境送出問題後立刻切庫：晚到的回應不顯示。
  - 在撤權情境點建議：顯示沒有權限，建議清空。

### 整合內容（Codex）

| 檔案 | 內容 |
|---|---|
| `codex/chat.mjs` | 用 Claude 的 `parseQuestion` 與 `rankActions` 接 `session.ts`。`delegate_inventory` 交給既有全品類搜尋（`src/lib/poster-search/service.ts`），需要 products、works、characters 三項授權。同名選擇、訂單引用、續頁、清空、撤權、422 停用 action 都在這裡處理 |
| `codex/server.mjs` | 隔離 API。`z.strictObject` 拒絕所有多餘欄位。cookie＋對話 id 綁定工作階段，5 分鐘未用即作廢；401／403 時作廢。另有 Origin／Host 檢查與 4 KB 上限 |
| `codex/scenarios.mjs` | 依 QA 的 `extra-fixtures.json` 組出 9 種情境。商品搜尋用 M4 的真實 migration 與 RPC（PGlite） |
| `codex/site.tsx`、`src/components/assistant/AssistantReport.tsx`、`Assistant.tsx`、`Assistant.module.scss` | 對話元件加上 `exchange`／`onReset`，提供三題按鈕、同名選擇、訂單按鈕與下一頁。**沒傳 `exchange` 時（正式站）行為與文字和原本相同** |
| `codex/chat.test.mjs`、`codex/browser.mjs` | 整合測試與 3 種視窗尺寸的瀏覽器測試 |

財務：QA 的財務試料採月結，專案現行帳期是雙月（`get_financial_period_preview`）。保留雙月規則；月結案例在隔離站標為未支援，不顯示可能錯誤的金額。`finance.period`、`finance.unsettled` 維持停用（見 data-map.md）。

### Claude 接續：API 權限測試 `codex/api.mjs`（30 項）

需先啟動隔離站，再執行 `node inventory-assistant/codex/api.mjs`。所有非 200 的回應都另外檢查：不帶建議、明細、搜尋結果、選項、摘要或引用，也不含試料私密欄位。

- **偽造權限與多餘欄位 → 400**：問題夾帶 allowed、scope、user、reference，action 夾帶 plan，偽造 action，open 夾帶 grants，未知角色或庫藏，非 uuid 的對話 id。
- **來源與格式**：沒有 cookie 或 Origin 不符 → 403，非 JSON → 415，過大請求 → 413。
- **跨工作階段 → 409**：同名選項和訂單引用，在同 id 換 cookie、同 cookie 換對話、切庫重開後重放，都回 409。原對話仍可使用。
- **撤權**：查詢中撤權回 403。之後同一對話的提問、點建議、續頁都回 409。
- **未登入與權限不足**：未登入 401、匿名 403，之後提問 409；viewer 查付款 403。
- **清空**：清空後重放選項回 409。

### 驗證結果

| 檢查 | 結果 |
|---|---|
| `codex/*.test.mjs` 加 `claude/*.test.mts` | 74/74 |
| `codex/api.mjs`（在 3216 執行） | 30/30 |
| `codex/browser.mjs`（在 3216 執行） | 1280×800、375×800、375×667 全部通過 |
| 舊商品搜尋回歸：search-upgrade、rag-start、tests/poster-genres | 232/232 |
| 舊商品搜尋瀏覽器測試：`search-upgrade/codex/browser.mjs`，在臨時 3212 執行，測完已關閉 | 3 種尺寸通過 |
| `npm run typecheck` | 通過 |
| `eslint inventory-assistant src/components/assistant` | 通過 |
| `npm test` | 197/200。失敗的 3 項是 media-worker 啟動測試，起因是工作區既有未提交的 `run-local.mjs` 修改，與 M6 無關 |

### 未測與待確認（給第三輪）

- **隔離站的登入替身**：cookie 是伺服器首頁發的隨機 uuid，但 API 只檢查格式，不檢查是否由伺服器發出；測試帳號也是由前端選單傳入。這兩點只適用於隔離站。接正式站時，必須改用 Supabase 登入與 RLS，身份與授權一律由伺服器取得。
- **尚未接正式網站與正式路由**：沒有測真實 Supabase 登入、正式 RLS 與欄位權限，也沒有測正式金額。
- **Hit@3 與首題命中**：由 Antigravity 依 `qa/next-three.json` 獨立計算，尚未執行。沒有真人點擊資料。
- **Claude 第一輪提出的介面建議尚未採用**：`terms` 分成名字與品類、名字唯一辨識後放入短期選取、取消狀態。
- **提供給使用者測試的 3216**：由 Codex 啟動，Claude 沒有停止或重啟。

第二輪完成，等待第三輪通知。

## M6 第三輪｜Claude 代行 Codex 修復（進行中）

使用者要求 Claude 接手 Codex 的第三輪分工，和 Antigravity 協作。Claude 的審查見 `claude/review.md`。審查找到 P1 3 項、P2 4 項，都已修正：
- `claude/` 解析器：跨庫加總、寫入動詞、「不含成本」誤擋、terms 只帶名字與品類、補充句、帶名字時不套用選取。
- `codex/chat.mjs`：解析器拒絕或要求釐清後，保留頁面已選的引用，不再清空。補測於 `chat.test.mjs`。

驗證結果：
- M6 測試 80/80。
- 商品搜尋回歸 232/232。
- typecheck 與 lint 通過。

尚待處理：
- 422 原因要分開說明。
- `terms` 一次只收一個品類。
- 等 Antigravity 的 `qa/round3-report.md`，收到後依報告修復。

3216 已由 Antigravity 在 11:49 重啟，載入了上述修正。Claude 沒有再重啟，以免中斷 Antigravity 的實測。

在 3216 上的驗證：
- 拒絕問題後追問：「他買過哪些商品」「他還沒付多少」仍可回答，結果為 120 元。
- 跨庫加總、催款會被拒絕。
- `codex/api.mjs` 30/30 通過。
- `codex/browser.mjs` 1280×800、375×800、375×667 都通過。

之後又修了一項（review #7b：第一句需要釐清時，不改答第二句），已補測；要等 3216 下次重新載入才會生效。等待 Antigravity 的 `qa/round3-report.md`。

### 依 Antigravity 第三輪報告修復（qa/round3-report.md）

報告結論為 0 件 P0，另有 P1 4 件、P2 5 件。處理如下：P1 全部修復；P2 修了 4 件，1 件說明不修。

| 報告項目 | 處理 | 修改位置 |
|---|---|---|
| P1-1 飯製海報混入立牌，並把張和個合併成「件」 | 只帶一個品類的整體庫存題不再交給商品搜尋，改由 M6 依品類篩選並分開單位。結果：1 種、4 張。正式站的商品搜尋語意不變（「海報」仍不限分類） | `claude/parse-question.ts` |
| P1-2「星海來信的小藍」查無資料 | 查角色時，名字找不到且含「的」，就拆成「作品名或別名＋角色名」，只取該作品下的角色。結果：5 張、2 個。只說「角色小藍」仍要選，不自動合併 | `codex/session.ts` 的 `qualified()` |
| P1-3 叫貨頁長句帶 O6、P1 誤判 | 叫貨頁已選表單時，沿用該表單；叫貨頁帶編號並問付款或件數時，判為叫貨。結果：未付 4 件；上一批快照 6 件，不重算 | `claude/parse-question.ts` |
| P1-4「那它有哪些已確認的角色」回 empty | 「它」指上一題的對象，其次是頁面已選的對象；都沒有選取時請使用者選。三輪追問結果：角色小藍，現貨 5 張、2 個 | `claude/lexicon.ts`、`parse-question.ts` |
| P2-1 未選對象時推薦落回庫存題（Hit@3 84.8%） | 依頁面補位：客人、叫貨、帳務頁先推 orders.unpaid；訂單頁先推 orders.pending。頁面題可用時仍以頁面題優先 | `claude/rank-actions.ts` 的 `PAGE_FALLBACK` |
| P2-2 422 訊息籠統 | session 回傳 `reason`，chat 依原因說明：沒有某分類、沒有上一批快照、一次只能一個分類、期間不符、未核實、缺必要紀錄、帳務缺雙月快照 | `codex/session.ts`、`chat.mjs` |
| P2-3 無法實測 finance.history | 「今日訂單」情境補上虛構雙月快照：2026-09-01～10-31，A 4,200、B 9,900。只有管理員有營收權限，A 庫成員查詢回 403 | `codex/scenarios.mjs` |
| P2-4「客人乙」查無資料 | **不修**。「客人甲／乙」只是試料的提示詞，正式資料不會有這種名稱。同名選項刻意用位置編號「客人 1／2」，避免洩漏提示。請改用選單或「客人 2」按鈕 | — |
| P2-5 M6-026 回 422 | 不能依品類篩選的問題（客人、訂單、叫貨）帶到品類時，改回 clarify，引導查看全部。商品題的品類視為商品名稱的一部分 | `claude/parse-question.ts` |

驗證：
- M6 測試 88/88，其中 `chat.test.mjs` 新增 7 項，逐一重現報告的步驟。
- 商品搜尋回歸 232/232。
- typecheck 與 lint 通過。
- 3216 已由 Claude 重啟，載入全部修正（PID 見 scratchpad）。在 3216 上：`api.mjs` 30/30 通過，`browser.mjs` 3 種尺寸通過；報告的每一步重現都改為預期結果。
- Antigravity 已於 2026-12-22 12:30 獨立複測：P1-1～P1-4、P2-1～P2-3、P2-5 全部通過，P2-4 同意不修。隔離站階段 0 P0／0 P1／0 待修 P2，通過驗收（見 `qa/round3-report.md` 第 8 節）。
- 尚未驗：正式 Next.js 路由整合、真實 Supabase 登入與正式 RLS、真實使用者點擊準確率。

## 接入正式站（2026-12-22，Claude）

使用者決定：M6 規則版全部領域接進正式站，不接模型，客人資料不送出站外。

- 解析器正式版移到 `src/lib/inventory-assistant/`（contract、lexicon、parse-question、rank-actions）；`claude/` 三個檔只轉出，M6 測試與隔離站共用同一份。
- 新增「誰／哪些人／哪些客人＋沒付款／沒出貨／沒包貨」→ 全部訂單（orders.unpaid／orders.pending），不再把「人有誰」當客人名字。叫貨問題（本批／上一批／結單）不受影響。
- 表單名稱含「預購」時，問本批／上一批叫貨照叫貨處理，不再被「預購尚未開放」擋下。
- 正式查詢：`src/lib/inventory-assistant/answer.ts`（規則與文字）＋ `supabase-store.ts`（登入者本人 client、RLS、每個查詢都限定 owner_id）。Vercel 無法保存對話，所以伺服器無狀態：上一題的對象由瀏覽器帶回，每次重新驗證對象屬於這個庫藏。
- 付款依正式欄位 `orders.payment_status`（paid／pending），金額＝商品小計＋運費收入−折扣（與訂單金額編輯頁相同）。等候包貨＝已付款且待處理或包貨中（與包貨頁相同）。
- 叫貨用既有 `get_claim_procurement`；上一批讀結單快照。上期結算只給管理員（settlements RLS 也只給管理員）。
- 商品、庫存、作品、角色名稱的問題仍交給既有商品搜尋。角色↔作品、版本、本期帳務、未結算尚無正式資料，回說明不回 0。
- 與 M6 隔離站的差異：正式站回答會顯示客人名稱（暱稱優先，與訂單頁相同），不顯示聯絡方式與備註；選項不再用「客人 1／2」。
- 驗證：`tests/inventory-assistant-answer.test.mts` 9 項；npm test 206 通過（3 項影片 worker 為既有失敗）；M6 88/88；typecheck、lint 通過；隔離站 browser 三尺寸與 api 30/30 通過。
- 未驗：正式資料與真實登入（需部署後由使用者實測）。

## Codex 接手複核與補救（2026-12-22）

核對 Claude 的網站接入與未提交變更、第三輪審查和 QA 複測後，將驗證範圍擴至 src/app/api/assistant/route.ts 和 production-exchange.ts。保留既有正式站的規則解析、簡潔回答及出庫日期查詢。

- 修正同名混單。姓名和暱稱相同仍須有相同的台灣手機號碼才合併重複建檔，缺號、非手機或不同號碼依客人 ID 分開。這是本次採用的保守識別規則，仍須確認共用電話的業務情形。聯絡資料只在伺服器比對，回覆與建議不帶電話。選到新對象、查無對象、取消、清空或逾時不沿用先前客人。
- 訂購單依原始品項計價，有入帳紀錄時按實收扣除。配單採來源總額，一般訂單沿用商品加運費減折扣。缺少商品對應不報成零件。未出貨包含待付款和已包未寄，待包貨限已付且有未包明細。歷史叫貨跨兩次 RPC 核對批次和結單時間。
- 網站 API 查詢前後均驗庫藏及角色，交叉檢查關聯庫別。頁面提示參與推薦，明細每頁 20 筆可續查。清空後忽略晚到結果，網站版記憶體上下文五分鐘失效。網站仍是無狀態 API，瀏覽器帶回對象 ID 由後端重驗，尚未具備隔離站的伺服端短期不透明引用機制。未新增正式資料庫設定。
- inventory-assistant/codex/production.test.mjs 透過 esbuild 載入實際路由與對話傳輸，替換登入和 Supabase 資料來源。測試同名、部分付款、配單、出貨、換題、重驗權限、跨庫、續頁及清空競態。沒有使用實際登入、正式資料或外部模型。新 PostgREST 巢狀投影、會員撤權、真實 RLS 仍須在隔離 Supabase 驗證。
- node --experimental-strip-types --test inventory-assistant/codex/*.test.mjs inventory-assistant/claude/*.test.mts search-upgrade/codex/*.test.mjs tests/inventory-assistant*.test.mts tests/claim-procurement-db.test.mts tests/packing-paid-orders.test.mts tests/packing-addons-db.test.mts 通過 262/262。npm run typecheck、相關目錄 ESLint 和 git diff --check 通過。
- node --experimental-strip-types inventory-assistant/codex/server.mjs 已重啟 http://127.0.0.1:3216 。隔離站 api.mjs 通過 30 項，browser.mjs 通過 1280×800、375×800、375×667。該站使用 chat.mjs 和虛構 PGlite，不能代替網站 Supabase 路由的實機驗收。
- npm test 通過 276/279。既有 tests/media-worker-startup.test.mts 三項因影片處理設定檔不存在而失敗，未改動其他工作中的 media worker。沒有操作正式庫、提交、推送或部署。
