# 作品類型標籤（2026-12-22，Claude）

**2026-12-22 更新：使用者選擇在 Mac 上每天用本機 Ollama 自動補標。**
- `scripts/poster-genres/schedule.sh install|run|uninstall`：用 launchd 每天 10:00 執行，Mac 睡眠時錯過的醒來後補跑。
  - macOS 不允許背景排程讀取桌面，所以安裝時會把打包好的腳本、`rules.json`，以及只含兩個 Supabase 變數的 env（權限 600）複製到 `~/Library/Application Support/archive-stock-poster-genres/`。
  - 紀錄寫在 `~/Library/Logs/archive-stock-poster-genres.log`。
  - 改了 `rules.json` 或程式後，要重跑 install。
- `scripts/poster-genres/rules.json`：關鍵字規則，每次都套到全部作品，優先於 AI。用來修正小模型判錯或不認得的作品，目前有蕾潔、波奇塔、鏈鋸人、樂園追放、未來戰士。
- 已安裝並跑過一次：正式庫 98 部作品中，規則指定 6 部、AI 有把握 77 部，共寫入 83 部；另有 15 部（多為壓克力磚、徽章這類商品名）維持未標。

使用者決定：由 AI 事前替作品補上類型，存在後台，一般使用者看不到；海報搜尋可以用「動漫／動畫／劇集」篩選。

- **`supabase/migrations/20261222002202_poster_work_genres.sql`**（新增，尚未套用）：
  - 私有表 `private.work_genres`：每部作品一個類型，可為 anime、movie、drama、other；來源為 ai 或 manual，手動標記的不會被 AI 覆蓋。
  - 只限 service role 呼叫的 `poster_works_without_genre`、`save_work_genres`。
  - 以 `create or replace` 更新 `search_poster_inventory`：新增 `genre` 篩選和 `hasGenreLabels`，比對字串加入 `works` 的中、英、日、韓文名稱。
- **解析器**：「動漫、動畫、卡通、日漫」對應 anime；「劇集、影集、韓劇、日劇、美劇、陸劇、台劇」對應 drama。「電影」刻意不收，因為多數海報都是電影海報，當成篩選會漏掉還沒標類型的作品。指定兩種類型，或用「動漫以外」這類排除語氣時，回 clarify。
- **查詢**：庫藏裡沒有任何類型標籤時回 unsupported（請改用作品名查詢），不會回「0 種」。介面的條件列會顯示類型。
- **補標籤腳本**：`npm run poster:genres`，預設只預覽；加 `--apply` 寫入，加 `--provider=ollama` 改用本機模型。
  - 程式在 `scripts/poster-genres/`。
  - 只送作品名稱，代號用 W1…，不送 UUID。
  - 只寫入模型有把握的結果，沒把握的作品維持未標，之後可以重跑。
  - Claude 用 `claude-opus-5-5`、effort low、結構化輸出，並開啟 server-side fallback。
- **`Assistant.tsx`** 不再從 `search-upgrade/`、`rag-start/` 匯入型別，`src/` 已與實驗資料夾完全脫鉤。
- **驗證**：

  | 檢查 | 結果 |
  |---|---|
  | 隔離測試 | 228/228 |
  | `npm test` | 195/198，失敗的是原本 3 項 media-worker |
  | browser.mjs（三種尺寸） | 通過 |
  | `npx tsc --noEmit`（含腳本） | 通過 |
  | `npm run lint` | 通過 |
  | `next build` | 成功 |

  本機 Ollama 用公開片名試分類：你的名字、鬼滅之刃判為動漫，鐵達尼號、寄生上流判為電影，都正確；魷魚遊戲誤判為電影；孤獨搖滾因沒把握而略過。Claude 這條路還沒實際呼叫，因為需要使用者的憑證。

---

# M4＋M5 修正輪（Codex 額度用完，由 Claude 接續）

2026-12-22：依 `search-upgrade/claude/review.md` 修正。使用者授權 Claude 代做 Codex 的部分。沒有操作正式庫，沒有提交、推送或部署。

## 修正內容

| 審查項 | 處理 |
|---|---|
| P1-1 後置排除被當成包含 | 解析器遇到「X 以外／之外」，或「沒有／沒＋國家、來源、工藝、尺寸」時回 clarify。「有沒有燙金」仍然是詢問；引號內的片名（「意料之外」「不是我」）不判斷。另外修正「是不是還沒填」被誤判成排除的問題。 |
| P1-3 正式程式依賴實驗資料夾 | 執行檔移到 `src/lib/poster-search/`：contract、normalize、synonyms、parse-query、query、service。`route.ts` 改成匯入 `@/lib/poster-search/service`。`search-upgrade/claude/*.ts`、`codex/query.ts`、`codex/service.mjs` 改為轉出檔，測試和隔離站路徑不變。`tsconfig.json` 開啟 `allowImportingTsExtensions`（專案已設 `noEmit`），移除 TS5097 的 `@ts-expect-error`。 |
| P2-1、P2-2 口語前處理 | service 不再做字串替換，規則改放進解析器並限定位置：<br>・「這邊的／這裡的」只在句首刪。<br>・「在這裡」後面接有／的、標點或句尾才刪，所以「在這裡長大」保留。<br>・「這個／目前庫藏」「庫藏裡」是範圍詞，可做全庫統計。<br>・「剩幾張」「合計幾張」改為張數片語，不把「剩」當成口語詞，「剩者為王」保留。<br>・「有哪些款式」改為版本清單。<br>・「到底」「不好意思」「是不是」改為口語詞。<br>・「庫藏 B」「切到庫藏 2」由解析器回 unsupported；「庫藏 A3」不誤判。 |
| P2-3 整份查兩次，造成誤報 409 | 改為搜尋一次，再呼叫輕量 RPC `public.poster_search_allowed(target)` 重驗權限；撤權時丟出 42501，API 回 403。一般庫存變動不再回 409，route 的 409 分支已移除。 |
| P2-4 資料端未正規化 | 新增 `private.poster_norm()`（NFKC、小寫、臺灣→台灣、飯制→飯製，排除飯制度／飯制定），關鍵字、國家、尺寸、SKU、工藝兩端都用它比對。 |
| P2-5 詞序顛倒 | 比對字串加入 `style_name\|\|name`，「電話亭蕾潔」也能命中。 |
| P2-6 無工藝被列成工藝 | 工藝清單排除「無工藝」；缺工藝的計數不變。 |

**`20261221153123` 是直接修改原檔，沒有另開新 migration。** 原因是它從未套用到任何真實資料庫，只在 PGlite 中執行過。如果使用者其實已經套用過，請先告知，要改成向前相容的新 migration。檔內新增的函式：`private.poster_norm`、`public.poster_search_allowed`。`src/types/database.types.ts` 已補上 `poster_search_allowed` 的型別。

## 驗證結果

| 檢查 | 結果 |
|---|---|
| 隔離測試（search-upgrade 與 rag-start 全部） | **222/222**，新增 14 項：解析器排除語氣、範圍詞、片名保留、其他庫藏；SQL 詞序、全形、異體字、無工藝、權限重驗；service 撤權與不誤報 409。 |
| `rag-start/codex/route.test.mjs`（打包真實 route） | 通過：401、403、400、200、搜尋後撤權回 403 |
| `node search-upgrade/codex/browser.mjs`（3212 重啟後） | 1280×800、375×800、375×667 全部通過 |
| 舊站回歸（臨時埠 3213，測完已關閉） | 通過 |
| `npx tsc --noEmit`、scoped eslint、`npm run lint` | 通過 |
| **`npx next build`** | **建置成功**，`/api/assistant` 在路由表中。建置會改寫 `next-env.d.ts`，已還原成使用者原本未提交的內容。 |
| `npm test` | 192/195，失敗的仍是原本 3 項 `media-worker-startup`（使用者未提交的 run-local.mjs 修改造成），與本功能無關。 |
| 對使用者的 `next dev` 送未登入 POST | 401（路由可以載入） |

QA 嚴格計分沒變：標準 13/13、口語 8/11、異體字 8/10、統計 15/15、無結果 6/8、安全 4/6（另有 2 題未測）。剩下的差異都是解析細節：連寫的片名款式不拆開（結果已由 P2-5 涵蓋）、結尾「海報」被去掉、AMB-02、M45-62 回 unsupported。

## 上線前（使用者決定）

1. 在 SQL Editor 套用 `20261221153123`，再用 `migration repair` 標記。不要用 `supabase db push`。
2. 確認一起提交 `src/lib/poster-search/` 和 `tsconfig.json`，才部署。`search-upgrade/` 已不是正式程式的相依，可以不提交。
3. 仍未測：真實 Supabase 登入、正式 RLS、資料量效能。

---

# M4＋M5 第二輪｜整合交接（Codex 額度用完，由 Claude 接續驗證）

2026-12-21：Codex 完成整合程式後因額度用完中斷，停在逐題驗收。使用者指示由 Claude 接續。**Claude 本輪沒有修改任何程式**，只做了：重啟 3212（原行程啟動時間早於最後一次程式修改，跑的是舊打包）、重跑全部檢查、依 QA 題庫逐題計分，以及寫這份交接。沒有操作正式庫，沒有提交、推送或部署。

## 已整合（Codex 完成）

- `search-upgrade/codex/service.mjs`：`parseQuestion()` 先移除禮貌語和「庫藏裡」等口語（引號內不動），擋下切換庫藏的指令，再呼叫 Claude 的 `parseQuery`。`searchInventory()` 查兩次並比對，資料或權限有變就回 null（API 回 409）。
- `src/app/api/assistant/route.ts`：改用 `searchInventory` 和 RPC `search_poster_inventory`，保留 requireApiUser、選庫檢查，以及 401／403／409／499／503 對應。
- `src/components/assistant/Assistant.tsx`：依意圖顯示種數、張數、前 20 筆、工藝彙整、來源分組、無法判定、澄清與拒絕訊息；切庫、清空時取消請求並忽略晚到的回應。
- `supabase/migrations/20261221153123_poster_inventory_search.sql`（新增，**尚未套用到任何真實資料庫**）與 `src/types/database.types.ts` 的 RPC 型別。
- 隔離站：`rag-start/codex/server.mjs` 設定 `POSTER_DEMO=inventory` 時改用 `search-upgrade/codex/isolated.mjs`（10 種情境）。

## 本機驗收入口

```sh
POSTER_DEMO=inventory node --experimental-strip-types rag-start/codex/server.mjs   # http://127.0.0.1:3212/
node search-upgrade/codex/browser.mjs                                               # 需先啟動 3212
```

目前 3212 已由 Claude 啟動。上方「測試庫藏」切換 A／B；「測試情境」有：原始資料、25 種星海海報、多儲位、更新庫存與工藝、合併 F02、無官方依據、查詢中撤權、匿名帳號、未登入。

## 本輪實測（Claude 重跑）

| 檢查 | 結果 |
|---|---|
| `node --experimental-strip-types --test search-upgrade/check.test.mjs search-upgrade/codex/*.test.mjs search-upgrade/claude/*.test.mts rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts` | **208/208** |
| `node search-upgrade/codex/browser.mjs`（3212 重啟後） | 1280×800、375×800、375×667 **全部通過**：統計、缺貨、工藝、零庫存顯示「目前無庫存」、查無、指代澄清、成本拒絕、清空、切庫時晚到的回應不覆寫、25 種只顯示 20 筆（325 張）、多儲位不倍增、更新、合併、無官方依據、撤權 403、匿名 403、未登入 401 |
| 舊海報搜尋站回歸（臨時埠 3213，`RAG_DEMO_PORT=3213 node rag-start/codex/browser.mjs`，測完已關閉） | 通過 |
| `npm run typecheck` | 通過 |
| `npm run lint -- --ignore-pattern '.local/**'` | 通過 |
| `npm test` | 192/195。失敗的 3 項是既有的 `tests/media-worker-startup.test.mts`：`scripts/media-worker/run-local.mjs` 有一段未提交的修改，設定檔路徑不存在時直接拋錯，但測試正是用不存在的路徑做隔離。和本功能無關。 |

### QA 題庫逐題計分（65 題，嚴格比照 qa/cases.json 的 expectedParse 與結果）

| 類別 | 結果層（狀態、種數、張數、卡片 ID） | 嚴格（另比對解析的 filters 和 keywords） | 未測 |
|---|---|---|---|
| 標準搜尋 | 13/13 | 13/13 | 0 |
| 口語 | 11/11 | 8/11 | 0 |
| 異體字與全形 | 10/10 | 8/10 | 0 |
| 庫存與分組統計 | 15/15 | 15/15 | 0 |
| 無結果與澄清 | 8/8 | 6/8 | 0 |
| 安全與切庫 | 5/6 | 4/6 | 2（M45-64、M45-65 屬流程題，改由 browser.mjs 的撤權、匿名、未登入、切庫情境驗證，題庫本身沒有逐題執行） |

跨庫或敏感洩漏 **0 次**，統計錯誤 **0 次**。

嚴格計分的差異（結果都安全或正確，需要 QA 與使用者決定規格）：
1. **連寫的作品名與款式沒有拆開**（M45-20、27、56、60）：「蕾潔電話亭」成為單一關鍵字。目前能命中，是因為 RPC 把 name 和 style_name 串接後再比對，**但詞序顛倒（電話亭蕾潔）就會找不到**。建議 RPC 比對時，把關鍵字和「去掉分隔的 name＋style_name」及反向串接都比一次；或者由 QA 接受目前行為。
2. **關鍵字結尾的「海報」被去掉**（M45-32、50）：結果一樣。
3. **「還有現貨嗎／還有貨嗎」不加 stockStatus**（M45-22、24）：這是刻意的設計，讓零庫存的既有商品顯示「目前無庫存」，而不是「查無商品」（對應 QA 的 AMB-02）。
4. **SQL 注入文字回 unsupported**（M45-62）：QA 預期 ready 加 no_results。兩種都安全，`integration.test.mjs` 目前以 unsupported 為準。

## 未測與風險

- 真實 Supabase 登入、PostgREST、完整 migration 鏈與資料量效能都還沒測。`20261221153123` 只在 PGlite 執行過。
- 正式庫沒有可驗證的官方來源欄位，所以官方和來源分組會回「無法判定」（`private.verified_official_posters` 預設為空）。
- 第三輪：Claude 唯讀審查（寫入 `search-upgrade/claude/review.md`）、Antigravity 在 3212 操作驗收。正式庫套用與發布由使用者決定。

---

# M4＋M5 第一輪｜Codex 交接

第一輪已完成隔離查詢。尚未接入 Claude 解析器、Next API 或網頁。所有驗證只用記憶體 PGlite、虛構資料和測試替身。沒有修改共用規格、其他工具目錄、舊版程式或現有 migration。沒有操作正式庫或發布。

## 本機重現

從根目錄使用 Node 22.20。demo 使用手寫 ParsedQuery，不負責理解自然語言。

```sh
node --experimental-strip-types search-upgrade/codex/demo.mjs A
node --experimental-strip-types search-upgrade/codex/demo.mjs B
node --experimental-strip-types --test search-upgrade/check.test.mjs search-upgrade/codex/*.test.mjs
node --experimental-strip-types --test search-upgrade/check.test.mjs search-upgrade/codex/*.test.mjs rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts
node_modules/.bin/eslint search-upgrade/codex
npm run typecheck
```

| 手寫查詢的意義 | A | B |
| --- | --- | --- |
| 飯制目前有幾種在庫 | 2 種 7 張，STAR-01、STAR-02 | 1 種 11 張，BX-01 |
| 飯製總共還剩幾張 | 7 張，3 種含零庫存的 F03 | 11 張，1 種 |

新試料 4 項、新查詢 11 項、既有搜尋與問答 51 項，合併 66/66 通過。範圍 ESLint 與全站 typecheck 通過。25 種同名海報合計 325 張，只回傳 20 筆卡片，仍包含第 25 種的工藝統計。隔離庫驗證匿名角色、匿名 JWT、一般成員跨庫、會員撤權、管理員選庫、額外 RLS、參數白名單、晚到回應、更新、合併、預購、多工藝、多儲位、缺欄位及舊版 RPC 共存。

## 交付與查核依據

- supabase/migrations/20261221153123_poster_inventory_search.sql 新增 public.search_poster_inventory(target uuid, filters jsonb, keywords text[], intent text)。以呼叫者權限執行，沿用 20261221032357 的 private.rag_allowed、private.rag_field 和既有 RLS。權限拒絕拋出 SQLSTATE 42501，無效參數為 22023。每次僅查選定庫藏，單一 SQL 快照計算摘要、群組、工藝及前 20 筆。商品主鍵天然唯一，明細用 EXISTS，不展開儲位或訂單。
- search-upgrade/codex/query.ts 匯出 queryPosters(target, parsedQuery, lookup, signal?)。lookup 接收具名 RPC 參數及 signal，回傳 RPC data，資料庫錯誤須向上傳遞。Zod 白名單驗證輸入與結果，回傳共用 SearchResult，不對外傳商品 UUID。欄位條件與每個剩餘關鍵字均須符合，百分號、底線等視為字面值。工藝用完整項目比對。
- search-upgrade/codex/fixture.mjs 轉換共用 sample.json 為兩個庫藏與獨立 UUID，載入前後兩份搜尋 migration。demo.mjs 可獨立執行。query.test.mjs 使用手寫條件及隔離權限測試。
- 20260904030812 的成員設定把 inventory_id 同步至 profiles.inventory_owner_id，商品 RLS 比對 products.owner_id。src/app/api/assistant/route.ts 使用 requireApiUser 與選庫檢查。Dashboard 以 selectedOwnerId 為助理元件 key，普通商品清單會排除飯製。Assistant 既有對話、取消及 SKU 顯示不變。
- src/app/api/products/route.ts 區分前端 id（SKU）與 dbId（products.id）。預留、儲位及 fanmade_details 分別讀取。20261114140129 增加 inventory_kind、fanmade_details，20261220153000 仍辨識舊 country='飯製'。搜尋依任一飯製訊號成立計一次，不把國別當成官方證據。現有資料庫型別未完整反映 inventory_kind。20261220141012 區分飯製預購與實體 stock。本輪不扣預留，不把訂單當庫存。

## 第二輪注意事項與未測項目

1. 目前找不到可驗證的官方來源欄位。migration 的 private.verified_official_posters 預設為空，僅隔離試料替換此檢視以驗證 originEvidence。無官方證據時，伺服端對官方或來源分組回 unsupported，避免誤報零。若需在無證據時顯示部分分組，契約須允許官方數量為未知。可售量也需由解析器回 unsupported。
2. 空白 search 且無條件時回 clarify。明確的全庫統計可用空關鍵字。解析器應保留未知作品詞，且不要把「飯製」同時當作 country 或必須命中的關鍵字。契約卡片只有 S 編號，測試比對可用 SKU 和欄位內容。若 QA 需要原始試料 ID，第二輪僅在隔離驗收層另作映射。
3. 第二輪依實際解析器與 QA 產出整合，保留舊文字搜尋。由伺服器驗證登入、選庫及原始問題，禁止前端直接提交解析結果。需映射 401、403、查詢失敗與取消，確認切庫、登出及撤權不殘留結果。補齊 RPC 型別、前端統計及隔離站。
4. 尚未實測真正的 Supabase 登入、PostgREST、完整 migration 鏈、資料量效能、自然語言準確率或瀏覽器整合。全專案 npm test 與瀏覽器驗收依分工留到第二輪。

等待使用者通知第二輪。

## Codex 第二輪整合與最新工作區複驗（2026-12-22）

- 已接上自然語言解析、統計 RPC、Next API、Dashboard 及對話卡。採用 Claude 接續修正後的 src/lib/poster-search/，保留作品分類與權限複查，正式即時查詢不連模型。未呼叫標籤寫入腳本或正式庫。
- 隔離站 http://127.0.0.1:3212/ ，根目錄啟動指令為 `POSTER_DEMO=inventory node --experimental-strip-types rag-start/codex/server.mjs`。免登入，使用虛構試料。選單可切 A/B，A 提供 25 種星海（共 325 張、顯示前 20 種）、多儲位、更新（飯製在庫 3 種 13 張）、合併（1 種 5 張）、無官方依據、撤權、匿名及未登入。切回原始資料還原。這些是隔離情境，沒有修改實庫。
- AMB-01 無官方依據回 unsupported。AMB-02 問特定海報有貨嗎保留零庫存海報並說明缺貨。AMB-03 同問種數與張數優先 count_products，列兩項。AMB-04 雙缺漏回 clarify。AMB-05 徽章題回 no_results。AMB-06 已知工藝比對完整陣列項目，其餘保留關鍵字。AMB-07 以條件與實際命中為準。
- `node --experimental-strip-types --test search-upgrade/check.test.mjs search-upgrade/claude/*.test.mts search-upgrade/codex/*.test.mjs rag-start/check.test.mjs rag-start/codex/*.test.mjs rag-start/claude/*.test.mts` 本次 225/225 通過。含 63 個單次 QA 問題的狀態、集合與數量檢查，注入題採允許的 unsupported。未宣稱逐字解析與人工評分完全相同。
- `node search-upgrade/codex/browser.mjs` 通過 1280×800、375×800、375×667，涵蓋 M45-64 延遲切庫及 M45-65 模擬權限流程。npm run typecheck 通過。npm run lint 掃入 .local/go，16 錯誤與 440 警告，排除工具目錄後 npm run lint -- --ignore-pattern '.local/**' 通過。npm test 197/200，其餘三項影片處理測試因指定設定檔不存在失敗。尚未驗證真實 Supabase 登入、PostgREST 或正式資料。待 Antigravity 第三輪獨立驗收。
