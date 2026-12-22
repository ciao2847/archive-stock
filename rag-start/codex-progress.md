# 海報搜尋第一版｜上線前交接

本節取代舊版啟動及驗收指引。下方前三輪記錄僅供追溯。尚未套用正式庫、提交、推送或部署。

## 海報版 P2 複驗

- 尚未套用的 migration 中，rag_search 和來源卡最多回傳 20 筆。同分依標題、SKU、原始 ID 排序，缺少 SKU 的同名商品排在後面。純搜尋保留 S1–S20。隔離站啟用 Ollama 時，畫面仍可瀏覽所有命中卡片，僅前 5 筆送給模型。回應前仍重新查驗整批結果。
- RPC 回傳獨立的 sku 欄位，卡片副標顯示「海報 · POST-002」，空白或缺值時隱藏整行。原始 ID 僅用於資料對照及頁內定位。隔離站選「更新 P02 工藝為燙金」後搜尋「燙金」即可查看有 SKU 的卡片，原始情境搜尋「水波紋」可驗證無 SKU 的卡片。
- 新增 25 筆同名海報測試，驗證 SQL、純搜尋結果及模型輸入上限。兩種 browser.mjs 模式皆新增副標顯示與隱藏檢查。未修改 claude/、qa/ 或操作正式庫。

## 本次變更

- 正式入口為登入後選取庫藏，點頂欄「海報搜尋」。原有對話紀錄、固定輸入框、Enter 送出、Shift+Enter 換行、清空對話及切庫取消均保留。
- Next 的 POST /api/assistant 只查文字，無模型依賴。即使設定 RAG_GENERATION 或 E5_REVISION，正式入口也不會啟動 Python 或呼叫 Ollama。僅隔離站可注入本機模型。
- 修改尚未套用的 supabase/migrations/20261221032357_inventory_assistant.sql。移除規則表、聯集、權限與排序分支，沿用專案 POSTER_CATEGORY 的「海報」分類，排除其他商品與合併品。保留 pgvector 型別、向量表、RLS、既有成員權限和回應前複查。
- 共用試料只含 P01、P02、P03 及 B99。A-update 將 P02 水波紋改成燙金，A-remove 將 P01 合併到 P02，選回原始資料即可還原。隔離站只顯示海報問題與切庫流程。未修改 claude/ 或 qa/。

## 啟動與瀏覽器驗證

從專案根目錄執行，站台與瀏覽器各用一個終端。預設站已啟動於 http://127.0.0.1:3210/ ，免登入、僅使用隔離試料。站台運行時無須重複啟動。

```sh
node --experimental-strip-types rag-start/codex/server.mjs
node rag-start/codex/browser.mjs
```

本機選用 Ollama 示範，可與純搜尋站並行。需要已安裝且運行中的 Ollama 和 qwen2.5:7b。測試結束已停止 3211。

```sh
RAG_DEMO_PORT=3211 RAG_GENERATION=ollama node --experimental-strip-types rag-start/codex/server.mjs
RAG_DEMO_PORT=3211 RAG_GENERATION=ollama node rag-start/codex/browser.mjs
```

## 本次實測

- `node --experimental-strip-types --test rag-start/check.test.mjs rag-start/codex/*.test.mjs` 通過 22/22，含非海報排除、隔離 pgvector、模擬 SDK 的 401、403、權限撤銷 409、禁止模型連線及海報工藝更新。
- `node --experimental-strip-types --test rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts` 通過 51/51，含 Claude 改用海報試料後的 29 項測試。
- `npm test` 通過 192/195，既有 tests/media-worker-startup.test.mts 三項因指定的影片處理設定檔不存在而提前退出。
- `npm run typecheck` 及 `node_modules/.bin/eslint rag-start/check.test.mjs rag-start/codex src/components/assistant` 均通過。
- 上述兩種 browser.mjs 指令於 Chrome 1280×800、375×800 均通過。純搜尋有結果時一律 search_only，Ollama 模式兩個尺寸共 8 次有結果時為 generated，引用 ID 在本次來源內。無符合資料時皆為 no_evidence。未對生成文字逐句評分，未使用真實 E5。

## 上線前步驟（尚未執行）

1. 確認影片設定檔測試失敗的處置。確認環境指向獨立 Supabase 測試專案，準備兩庫的測試帳號、一般成員、管理員、非海報與合併品，勿使用正式資料。
2. 確認隔離庫可使用 pgvector，擴充名稱為 vector，schema 須為 extensions。migration 會嘗試建立擴充，若 vector 已裝在別的 schema，先處理相容性。核對既有 private schema、權限函式、商品欄位及 migration 歷史，在隔離庫先套用此次 migration，檢查 PostgREST 可讀到 rag_search。文字版不需 E5 權重或向量回填。
3. 用 Next.js 連隔離庫實測登入、Dashboard 海報搜尋與 RLS。未登入 API 須回 401，非成員跨庫須回 403。另直接驗證匿名角色無 RPC 執行權、匿名 JWT 無資料、一般成員查不到其他庫藏、管理員每次只查指定庫藏。檢查切庫清空、權限撤銷、更新、合併及敏感欄位排除。測試站免登入，不能作為這一步的證據。
4. 確認正式環境不需 Ollama 或 E5 設定，備份並核對待套用 SQL、pgvector 及既有 migration 狀態。隔離驗收完成後，由使用者手動套用上述 migration 到正式 Supabase，再安排網站發布。若已存在不同版本的同名 migration，先比對差異，不要重複套用。

---

# M3 第一輪｜搜尋原型

本輪只新增 rag-start/codex/ 與本檔。共用試料、其他工具目錄及既有工作區差異保持原樣。沒有接正式庫、提交、推送、部署或變更依賴。未開始第二輪。

## 本機入口

從專案根目錄執行，每次建立全新的記憶體 PGlite。fixture.mjs 把虛構試料映射為隔離表，A、B 各模擬一個成員情境。

```sh
node rag-start/codex/demo.mjs A '回填照片缺了日期，要交給誰確認？'
node rag-start/codex/demo.mjs A 'A17 合約金額？'
node rag-start/codex/demo.mjs A '蕾潔 電話亭'
node rag-start/codex/demo.mjs B 'B17 缺日期'
node --test rag-start/check.test.mjs rag-start/codex/search.test.mjs
node_modules/.bin/eslint rag-start/codex/*.mjs
```

文字搜尋分別可查 A17-1、無資料、三筆共圖商品、B17-1。7 項測試通過，新增 JS 的 ESLint 通過。另實跑無快取模型降級。文字比對用中文雙字及英文數字詞，命中超過四分之一才納入。門檻是初值，仍可能誤判。

## 授權及資料

- 20260904030812 與 20260921080639 migration 將 membership.inventory_id 同步到 profiles.inventory_owner_id。private.current_inventory_owner_id() 讀取後者。商品 RLS 比對 products.owner_id，管理員有跨庫讀權。account API 取 inventory_databases 作為庫藏清單，Dashboard 以 selectedOwnerId 篩選，products API 排除合併品。搜尋限定單一庫藏，一般成員須同時符合兩個紀錄，管理員仍須指定存在的庫藏。匿名角色禁止執行，另排除匿名 JWT。
- schema.sql 是隔離 SQL 草案，含即時白名單投影、人工核准文字規則表、向量表、RLS、rag_search RPC。商品依 ID 保留，style_name 依 database.types.ts，未引用成本、備註、圖片。檢索先限定可見資料，最多五筆。更新後內容版本不符、刪除或合併的舊向量不參與搜尋，舊快取尚未實體清理。
- search.mjs 的 sync 供受信任且具使用者情境的本機寫入端使用，每批最多八筆，編碼失敗重試一次。search 回傳 mode、sources 與分開的 references。片段連結留待第二輪綁定頁面。stillCurrent 用當下使用者權限重查整批原文，第二輪回應前須呼叫並核對目前選庫，失敗丟棄結果。
- e5.mjs 僅讀本機 intfloat/multilingual-e5-small，需 python3、sentence_transformers、已快取模型及 E5_REVISION 設成該快照完整 40 位 commit SHA。使用 query: 與 passage: 前綴、正規化、384 維及模型版本分隔。此機缺套件及快照，未驗證真實模型版本、輸出或語意品質。合成向量僅測 pgvector 排序、版本、重試及失效。餘弦門檻 0.85 尚未校準。

## 尚未驗證

本機無 Supabase CLI、Docker 或 psql。尚未產生正式 migration。隔離測試模擬 auth、成員及商品 RLS，未覆蓋完整 migration、管理員、真實 JWT、PostgREST、正式 schema 相容性及併發切庫。第二輪再驗證並接登入頁面、來源連結及 Claude 問答，執行全站檢查。未做 Tag 或圖片辨識。

## 第二輪整合與驗收入口

本機網址 http://127.0.0.1:3210/ 。從根目錄執行以下指令重啟已停止的站台，需使用 Node 22.20 或相容版本。

```sh
node --experimental-strip-types rag-start/codex/server.mjs
```

- 這是獨立隔離站，免帳密，以選單模擬 A、B 成員，沒有正式連線或登入繞過。與 Dashboard 共用 Assistant.tsx、ask、Claude answerQuestion 與資料庫 migration。正式應用程式入口在登入後選庫藏，再按頂欄「庫藏助理」。POST /api/assistant 經 requireApiUser 及使用者身分的 rag_search RPC。收到模型結果後重新查詢比對，資料或可見權限改變會捨棄回答。切換庫藏時元件重建並中止前次請求。
- A 問「回填照片缺了日期，要交給誰確認？」查看 A17-1。再問「A17 合約金額？」應顯示資料不足。選「更新規則 A17-1」後重問第一題，確認改為駐地品管工程師。「刪除 A17-2、合併 P01」用 TC-13 兩題分開驗證。切回原始資料還原。各情境初次使用時各自建立記憶體資料庫，若有 E5 會同步該情境索引。切 B 問「紫色樣品限定版的工藝是什麼？」再切回 A 確認清空。離線模式直接測試即可，若本機已有 Ollama，啟動前可設 RAG_OLLAMA_MODEL=missing-qa-model:offline。
- 第一輪 schema.sql 已移至 supabase/migrations/20261221032357_inventory_assistant.sql，使用 npm 快取的 Supabase CLI 產生檔案。只在 PGlite 執行。資料庫型別新增 RPC 宣告。沒有操作正式庫。未執行真實 Supabase migration、登入及 PostgREST 整站測試。Next 應用需先在隔離 Supabase 套用 migration 並由可信任寫入端執行 sync 才會有向量，未設定常駐背景同步。即時投影仍能讀取更新後文字。
- 本機欠缺 E5 快照、sentence_transformers 與 Ollama，展示為搜尋原型。語意排序以合成向量測試，生成用測試替身驗證。未驗證真實語意品質或生成正確性。QA 案例只驗證離線模式、來源與資料隔離，未代替第三輪人工驗收。

### 第二輪檢查

- node --experimental-strip-types --test rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts 通過 50 項，涵蓋 15 個 QA 案例的隔離檢查及 Next API 模擬 SDK 測試。
- node rag-start/codex/browser.mjs 在 Chrome 1280 與 375 寬度通過，含切庫時延遲回應、原文、更新、合併、無資料。
- npm run typecheck 通過。npm run lint 全部 16 個錯誤與 440 個警告來自 .local/go，npm run lint -- --ignore-pattern '.local/**' 通過。
- npm test 通過 192/195，tests/media-worker-startup.test.mts 三項因指定設定檔不存在而提前退出。未修改無關影片處理檔案。

## 第三輪｜依 Claude 與 Antigravity 報告修復

已核對 README、Claude 狀態、QA 第二輪報告與狀態，以及工作區的對話版元件與樣式。兩份報告均未列 P0 或 P1。保留既有對話版與提示詞，未修改 claude/ 或 qa/。

1. assistant.mjs、search.mjs 把查詢的 AbortSignal 傳入 e5.mjs 的 execFile，單次編碼逾時從 60 秒降為 10 秒。取消查詢會停止子行程並中斷查詢，逾時或模型不可用仍可降級。隔離站各情境共用的初始索引同步獨立於單次提問。
2. server.mjs 用專案 32px PNG 回應 /favicon.ico，並移除隔離頁 body 預設外距。
3. site.tsx 依跨庫流程涉及的庫藏篩選，A、B 的驗收問題皆列出 TC-15 一次。
4. 保留 no_evidence 時已授權且重新核對過的來源卡。卡片預設收合，沒有「已引用」標記，使用者可在 7B 誤拒答時自行比對。檢索沒有結果時不顯示卡片。

隔離站已重啟於 http://127.0.0.1:3210/ 。本輪僅使用本機與虛構資料，未連正式庫、提交、推送或部署。

- `node --experimental-strip-types --test rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts` 通過 52/52，無跳過。新增 e5.test.mjs 用真實子行程替代模型，驗證取消後 PID 消失且沒有再查文字。未驗證實際 E5 權重與語意品質。
- `node rag-start/codex/browser.mjs` 在 1280×800、375×800 通過。涵蓋 favicon 200、A/B 清單 TC-15、來源收合、無資料、更新、合併及切庫。測試支援生成與離線兩種卡片狀態，未逐題評分生成內容。
- `npm run typecheck` 與 `node_modules/.bin/eslint rag-start/codex` 均通過。未重測登入後的真實 Supabase 流程。
