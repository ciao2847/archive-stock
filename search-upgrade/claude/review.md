# M4＋M5 第三輪唯讀審查（Claude）

2026-12-21。審查範圍：Codex 第二輪整合的條件保留、SQL 參數、授權、統計、20 筆上限、併發切庫、撤權與失敗處理。本輪沒有修改任何程式，只寫這份報告。

審查的檔案：
- `search-upgrade/codex/service.mjs`
- `search-upgrade/codex/query.ts`
- `search-upgrade/codex/fixture.mjs`
- `search-upgrade/codex/isolated.mjs`
- `supabase/migrations/20261221153123_poster_inventory_search.sql`
- `src/app/api/assistant/route.ts`
- `src/components/assistant/Assistant.tsx`
- `src/components/dashboard/Dashboard.tsx`（掛載處）
- `src/lib/api/server-auth.ts`
- 我自己的 `search-upgrade/claude/*`（逐題驗證時發現自身問題一併列出）

## 處理狀態（2026-12-22 修正輪）

P1-1、P1-3、P2-1 到 P2-6 都已修正並驗證，詳見 `search-upgrade/codex-progress.md` 開頭。P1-2（先套 migration 再部署）由使用者執行。

## 結論

- **P0：沒有。** 沒發現越權、跨庫或敏感欄位外洩，也沒發現統計倍增或被 20 筆截斷。
- **P1：3 項。** 一項是解析器（我的程式），兩項是上線流程。
- **P2：6 項。**

## 已確認沒問題的部分

| 項目 | 依據 |
|---|---|
| 授權分兩層 | API 先跑 `requireApiUser`（401／非 staff、admin 回 403／未綁庫回 403）；非 admin 只能查 `auth.inventoryOwnerId`（route.ts:17）。RPC 是 security invoker，開頭檢查 `private.rag_allowed(target)`（拒絕匿名 JWT、檢查成員資格）和 `my_role`，失敗時丟出 42501，route 轉成 403。 |
| SQL 參數 | 全部經 PostgREST 具名參數傳入，沒有拼接 SQL。關鍵字用 `strpos`，不用 `LIKE`，所以 `%`、`_` 只是一般字元。filters 的鍵、型別、長度和列舉值在 TS（zod strictObject）和 SQL 各驗一次；`keywords` 最多 32 個、不得為 null 或空白。`search_path=''`，函式只開放給 authenticated。 |
| 敏感欄位 | 卡片只輸出名稱、款式、預購款、國家、工藝、尺寸、來源、SKU、庫存。成本、備註、圖檔、UUID 都沒有選取；卡片 ID 改編成 S1…。 |
| 統計 | `eligible` 以商品主鍵為單位，不 join 儲位、預留或訂單，所以多儲位不會倍增。排除已合併商品和非海報分類。總種數、總張數、分組、工藝都在 `matches` 上算完，才截取 20 筆（`page`）。TS 端核對 `sources.length === min(totalProducts, 20)`，不一致就丟錯（503），不會顯示錯的數字。 |
| 排序穩定 | 分數 → 標題 → SKU（null 排後）→ id。 |
| 官方依據 | `verified_official_posters` 目前恆為空，群組統計和「官方」篩選都回 unsupported，不會編造「官方 0 種」。 |
| 撤權 | 查詢前撤權：RPC 回 42501 → 403。兩次讀取之間撤權：第二次讀取回 42501 → 403。UI 收到 401／403 會清掉整段對話，只留錯誤。不會把錯誤顯示成「0 種」。 |
| 併發切庫 | `AssistantButton` 以 `key={authScope:selectedOwnerId}` 掛載，切庫時元件重建；卸載時 abort 進行中的請求，晚到的回應被 `signal.aborted` 擋下。進行中不能再送出（`busy`）。清空會 abort 並清掉對話。 |
| 失敗處理 | RPC 錯誤、回應格式不符（zod）、結果不完整都回 503「搜尋服務暫時無法使用」；中斷回 499；結果在兩次讀取之間改變回 409。UI 對非 JSON 回應會走 catch 顯示連線錯誤。 |
| 真實 schema 欄位 | RPC 用到的 `inventory_kind`、`merged_into_product_id`、`preorder_item_name`、`poster_crafts`、`poster_size`、`style_name`、`fanmade_details.owner_id` 都存在於既有 migration 或正式型別中。`stock` 有 `check (stock >= 0)` 而且不可為 null，符合 zod 的非負整數檢查。 |
| 能否啟動 | 對使用者正在跑的 `next dev`（:3000）送未登入 POST `/api/assistant`，回 401：route 連同 `.mjs → .ts` 的匯入鏈在開發模式下能編譯。**`next build` 沒有跑**，見「未測」。 |

## P1（上線前要修）

### P1-1　後置的排除語氣被當成「包含」（解析器，我的程式）

- **重現**（`parseQuestion` 輸出）：

  | 問句 | 解析結果 |
  |---|---|
  | `飯製以外的海報` | `filters.originType:"fanmade"`、keywords `["以外"]` |
  | `飯製之外有幾種` | `count_products`、`originType:"fanmade"`、keywords `["之外"]` |
  | `韓國以外的海報` | `country:"韓國"`、keywords `["以外"]` |
  | `沒有燙金的蕾潔` | `craft:"燙金"`、keywords `["沒","蕾潔"]` |

- **影響**：條件被反轉成「包含」，再加上「以外」「沒」這類關鍵字，幾乎必定 0 筆，畫面會回「找不到符合條件的海報」，或者統計題回 0 種。真實答案其實是 N 種，屬於誤導性的統計錯誤。前置的「除了／非／不是」已經會正確回 clarify。
- **位置**：`search-upgrade/claude/synonyms.ts:172` 的 `NEGATION_PATTERN` 只認前置詞。
- **建議**：加入後置的「以外／之外」，以及「沒有＋（工藝、國家、尺寸、來源詞）」，都回 clarify。「沒有工藝」已經另有 clarify，要保留；「沒填」「未填」仍然走 missing。這在我的 `claude/` 範圍內，修正輪由我修並補測試即可，Codex 不用動。

### P1-2　上線順序：先套 migration，再部署程式

- **重現**：正式庫還沒有 `search_poster_inventory`。新的 route 先部署的話，PostgREST 回函式不存在，所有問句都回 503「搜尋服務暫時無法使用」（和先前使用者遇到的情況相同）。
- **位置**：`src/app/api/assistant/route.ts:24`，以及 `supabase/migrations/20261221153123_poster_inventory_search.sql`。
- **建議**：先在 SQL Editor 套用 `20261221153123`，再用 `migration repair` 標記為已套用，最後才部署。不要用 `supabase db push`，因為還有其他未套用的 migration 會被一起推上去。這個 migration 是純新增，先套用不影響舊版 route（舊版用 `rag_search`）。

### P1-3　正式程式依賴未追蹤的實驗資料夾

- **重現**：`route.ts` 匯入 `search-upgrade/codex/service.mjs`，它再匯入 `search-upgrade/claude/{parse-query,normalize,synonyms}.ts` 和 `codex/query.ts`。`git status` 顯示整個 `search-upgrade/` 都還沒加入版本控制（`??`）。如果只提交 `src/`，Vercel 建置時會找不到模組。
- **建議**：上線前二選一：
  - 把這 5 個執行檔（加上 `contract.ts`、`service.d.mts`）移到 `src/lib/poster-search/`，src 不再依賴實驗資料夾，比較好。
  - 或者確定 `search-upgrade/` 會一起提交。

  移動之後還要處理 `.ts` 副檔名匯入（目前靠 `@ts-expect-error TS5097`），可改成無副檔名匯入，並讓測試改由打包或 tsx 執行。

## P2（可排在上線後）

| # | 問題 | 重現 | 位置 | 建議 |
|---|---|---|---|---|
| P2-1 | 口語前處理會吃掉片名 | `在這裡長大 海報` → keywords `["長大"]`。片名中含「這邊的／在這裡／庫藏裡／這個庫藏」時，沒加引號就會被刪掉。 | `codex/service.mjs:12` | 只刪句首或句尾，或者只在後面接「有／的海報」時才刪；片名靠引號保留。 |
| P2-2 | 「庫藏裡有幾張」回 clarify | 「庫藏裡」被換成空白後只剩「有幾張」。「海報有幾張」「這個庫藏的海報有幾種」都正常，只有這種說法失敗。 | `codex/service.mjs:12` | 換成「海報」而不是空白，或者由解析器把「庫藏」列為全庫詞（可由我在 `synonyms.ts` 的 WHOLE_SCOPE_TERMS 補上）。 |
| P2-3 | 每題查兩次整份結果，正常庫存變動會造成 409 | 兩次 RPC 之間如果剛好有結帳扣庫存，JSON 不同就回「來源或權限已變更」。延遲和資料庫負載也加倍；加上驗證流程共 5 次往返。 | `codex/service.mjs:37-42` | RPC 本身是單一快照。撤權的重查改成只重驗權限（輕量呼叫 `rag_allowed` 或 `my_role`），資料變動不必回 409。如果 QA EXT-06 堅持要整份重查，至少把比較範圍限制在權限。 |
| P2-4 | 資料端沒有做正規化 | 問句會做 NFKC 和異體字轉換（臺→台），資料庫欄位卻原樣比對：品名寫「臺北」或全形英數字時，關鍵字比對不到。 | migration `matches` 的 `strpos(lower(...))` | 在 SQL 對資料也做 `normalize(..., NFKC)`，並對資料套用同一組異體字轉換（例如 `translate(x,'臺','台')`）；或者讓解析器同時送出原字和轉換後兩組關鍵字。 |
| P2-5 | 作品名和款式詞序顛倒時找不到 | `電話亭蕾潔` → 單一關鍵字，比對 `name\|\|style_name`（蕾潔電話亭）失敗。 | 同上 | 多比對一次 `style_name\|\|name`，或者把去掉空白的名稱和款式各自做子字串比對。 |
| P2-6 | 「無工藝」被列成一種工藝 | 列出工藝時會顯示「工藝有燙金、無工藝」。 | migration `crafts` 彙整；`codex/query.ts` 工藝文案 | 彙整時排除「無工藝」，改成另外顯示「N 種標示為無工藝」。 |

## 未測，不算通過

- **`next build`（正式建置）**：只確認開發模式可以編譯。使用者的 `next dev` 正在跑，我沒有執行，避免干擾。修正輪請 Codex 在不影響 dev 的情況下跑一次。
- **真實 RLS 政策**：隔離站在 PGlite 中重建 `products`、`fanmade_details` 的 RLS（`fixture.mjs:38-39`）是簡化版，不是正式政策；RPC 的 migration 本身是真檔。真實 Supabase 的登入、PostgREST 錯誤碼和效能都還沒測。
- **正式庫套用**：`20261221153123` 還沒套用。套用和上線由使用者決定。
- **QA 嚴格計分的差異**（M45-20、22、24、27、32、50、56、60、62）：都是解析細節或規格歧義（AMB-02），結果層正確或安全，詳見 `search-upgrade/codex-progress.md`。

## 修正輪建議分工

1. **Claude**（`search-upgrade/claude/`）：
   - P1-1 補排除語氣。
   - P2-2 解析器端補全庫詞。
   - 各加測試。
2. **Codex**：
   - P1-3 搬移或確定提交範圍，並跑 `next build`。
   - P2-1、P2-3。
   - P2-4 到 P2-6 視時程處理，需要新的向前相容 migration。
   - 重跑 208 項隔離測試、browser.mjs 和 npm test。
3. **使用者**：依 P1-2 的順序套用 migration，再部署。
