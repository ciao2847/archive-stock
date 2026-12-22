# 身分驗證與效能架構審查｜Claude Code

2026-12-22。範圍：JWT、Session、Cookie、自動刷新、權限快取、Next.js SSR、安全性。本輪未修改程式、未連正式資料庫、未提交或部署。

標記：**[確認]** 讀過程式碼或官方文件；**[推測]** 有依據但未實測；**[待測]** 需要實測才能下結論。

官方文件（2026-12-22 讀取）：
- getClaims：https://supabase.com/docs/reference/javascript/auth-getclaims
- getUser：https://supabase.com/docs/reference/javascript/auth-getuser
- Sessions：https://supabase.com/docs/guides/auth/sessions
- Signing keys：https://supabase.com/docs/guides/auth/signing-keys
- Next.js SSR：https://supabase.com/docs/guides/auth/server-side/nextjs

---

## 1. 現有架構分析

### 1.1 一次已登入的 API 請求實際做了什麼 [確認]

| 順序 | 位置 | 動作 | 網路請求 |
|---|---|---|---|
| 1 | `src/proxy.ts` → `src/utils/supabase/middleware.ts:58` | `getClaims()` 驗證並視需要刷新 | 非對稱金鑰：0（本機驗證，公鑰有快取）；對稱金鑰 HS256：1 次 Auth；access token 過期時再加 1 次刷新 |
| 2 | `src/lib/api/server-auth.ts:28` | `getUser()` | **一律 1 次** Auth 伺服器 |
| 3 | `server-auth.ts:36-44` | `my_role` 與 `profiles` 同時查 | 2 次 PostgREST，耗時約 1 個來回 |
| 4 | 各 API | 實際資料查詢 | ≥1 |
| 5 | `src/app/api/assistant/route.ts` | `poster_search_allowed` 與回答同時查；回答為 ok 或有選項時，**之後再依序 recheck 一次** | +1 個依序的來回 |

依序的網路來回，最少：proxy（0 或 1）＋ getUser（1）＋ 角色與庫藏（1）＋ 資料（≥1）。助理查詢再加 recheck（1）。

### 1.2 是否重複驗證 [確認]

是。同一個請求先在 proxy 用 `getClaims()` 驗過一次，進到 API 後 `requireApiUser()` 再用 `getUser()` 向 Auth 伺服器驗一次。頁面 `src/app/page.tsx:7` 也呼叫 `getClaims()`，但非對稱金鑰下是本機驗證，成本很低。

`requireApiUser()` 是全站共通的瓶頸：全站 40 個 API 都經過它，每次至少 2 個依序的網路來回。

### 1.3 Auth 約 500 ms 的可能原因

- **[推測] 地理距離。** 數字是在 localhost:3000 量的。每個來回都要從本機到 Supabase 所在區域，`auth`（getUser 加上角色與庫藏）是 2 個依序來回，每個 200 到 250 ms 就剛好是 500 ms。這不能代表 Vercel 上的表現。
- **[待測] Vercel 函式區域和 Supabase 區域是否一致。** 這是正式站最可能的主因。Vercel 函式預設在美東（iad1）；如果 Supabase 在亞洲，正式站每一次查詢都要橫跨太平洋。只改設定就能解決，不用改程式。
- **[待測] 專案的 JWT 簽章是否為非對稱。** 如果還是 HS256，proxy 的 `getClaims()` 每次也會向 Auth 伺服器發請求，等於每個請求驗證兩次都走網路。
- **[推測] 冷啟動。** Server-Timing 從函式開始執行才計時，冷啟動完全不在數字裡。

### 1.4 Server-Timing 是否足夠 [確認]

不夠，有三個缺口：

- `auth` 把 getUser 和角色、庫藏查詢合在一起，分不出哪一段慢。
- proxy 的時間沒有計入。
- 冷啟動也沒有計入。

建議拆成 `auth.user`、`auth.profile` 兩段，proxy 另外加 `proxy` 計時；再拿 DevTools 的「Waiting for server response」對照總時間。

---

## 2. Codex 提案中正確的部分

- **方案 A 正確。** Supabase 的 access token 加 refresh token，就是 userKey 的同一套機制：有效期限、到期自動換新、登出作廢都有。[確認] 文件：「refresh tokens never expire but can only be used once」。access token 預設 1 小時。不需要再自建一套 userKey。
- **方案 B 方向正確。** 官方 Next.js 指南寫的是「Always use `supabase.auth.getClaims()` to protect pages and user data」。[確認]
- **方案 D 正確而且必要**，見第 4 節。
- **方案 E 的目標在現行架構下大多已經做到**，見第 5 節。

## 3. 錯誤或不完整的部分

### 3.1 方案 B 有前提，而且「撤權」的取捨要說清楚

- **[確認]** `getClaims()` 只有在非對稱簽章（ES256、RS256）下才會在本機驗證。文件原文：「If the project is not using an asymmetric JWT signing key … it always sends a request to the Auth server」。HS256 的專案換成 `getClaims()` 完全不會變快。所以要先確認專案的簽章演算法。
- **[確認]** 官方沒有說 `getClaims()` 能偵測已登出、停權或刪除帳號。文件只提供一種偵測登出的方法：比對 JWT 的 `session_id` 是否還在 `auth.sessions` 表裡。
- **提案漏掉的關鍵 [確認]：** 現在的 `getUser()` 並沒有提供提案以為的那種保護。
  - 前端本來就直接用瀏覽器的 Supabase client 連資料庫，例如 `src/lib/api/products.ts:59`、`src/lib/api/claims.ts:44`。
  - 同一個 JWT 直接送到 PostgREST 時，只會檢查簽章和到期時間，不會呼叫 getUser。
  - 結論：被登出或停權的使用者，手上的 JWT 在到期前，**本來就能直接讀資料庫裡 RLS 允許的資料**。API 裡的 `getUser()` 只擋得住「經過 API 的那條路」。
  - 所以把 API 改成 `getClaims()`，並不會讓資料外洩的時間窗變長。這個時間窗本來就由 JWT 的到期時間決定，預設 1 小時。

### 3.2 方案 C（伺服器記憶體裡的權限快取）不建議

- **[推測] 命中率低。** Vercel Serverless 會同時開很多個執行個體，冷啟動後記憶體也會清空，快取很難命中。
- **[確認] 撤權後還會有效一段時間。** 例如 admin 降成 staff 後，最長 30 到 60 秒內，API 層仍會把他當成 admin。助理的 `answer(..., { admin })` 就是用這個值決定要不要回答帳務。
- **[推測] 跨使用者污染。** 快取的鍵只要少一個維度（使用者、session、庫藏），就會把 A 的權限給 B。
- **[推測] Redis 不需要。** 加一層 Redis 本身就要一次網路來回，跟直接查資料庫差不多，還多一套要維運的服務。

**替代方案：**

| 做法 | 效果 | 代價 |
|---|---|---|
| 合併成一個 RPC，一次回傳角色和綁定的庫藏 | 少 1 個請求；因為原本就同時查，時間只省一點點 | 新增 1 個 migration |
| 用 Custom Access Token Hook 把角色、庫藏寫進 JWT | API 層完全不用查資料庫 | 權限變更最長要等 JWT 到期（1 小時）才生效 |

第二種做法只有在「RLS 每次都查即時資料表」的前提下才安全。目前 `private.rag_allowed` 用的是 `my_role()` 和 `inventory_database_members`，屬於即時查詢 [確認]。但其他資料表的 RLS 有沒有都這樣做，要由 Codex 逐一確認。

### 3.3 方案 E 少了「proxy 和瀏覽器兩邊都在刷新」的風險

- **[確認]** 這個專案兩邊都在刷新 token：
  - 伺服器：proxy 每個請求都呼叫 `getClaims()`，必要時會刷新。
  - 瀏覽器：`src/app/providers.tsx:16` 建立了瀏覽器 client，並常駐監聽 `onAuthStateChange`；瀏覽器 client 預設會自動刷新。
- 官方 Next.js 指南特別警告這種情況（「Why does refreshing in two places sign users out?」）：兩邊同時刷新可能觸發重複使用偵測，「looks like users being signed out at random」。
- Supabase 有 10 秒的重複使用寬限期，也允許使用上一個 token，可以吸收大部分的同時刷新。[確認]
- 超過 10 秒仍重複使用時，整個 session 會被終止。[確認]
- **[待測]** 多分頁、裝置休眠後醒來、多個 API 同時剛好在到期時送出，這三種情況要實測。

### 3.4 新的效能問題：助理路由的依序 recheck

本機版本的 `assistant/route.ts` 在回答完成後，又**依序**呼叫一次 `poster_search_allowed`。查詢成功時固定多 1 個來回。

它只防備查詢那幾百毫秒內剛好被撤權的情況。但資料讀取的當下 RLS 已經把關過了，而且依 3.1，撤權本來就有 JWT 到期的時間窗，所以這一層的實際效益很小。建議拿掉，或改成與回答同時進行。

---

## 4. 潛在安全風險

| 風險 | 判斷 |
|---|---|
| 停權或登出後舊 JWT 仍有效 | **[推測] 會**，直到到期，預設 1 小時，而且不論 API 用 getUser 或 getClaims（見 3.1）。官方建議：縮短 JWT 時效，或只在最敏感的操作比對 `auth.sessions`。[確認] |
| admin 降成 staff | 只要權限檢查查的是即時資料表，降級立刻生效。用快取或 JWT claims 判斷時，會延遲到快取或 JWT 到期。 |
| 被移出庫藏 | RLS 查 `inventory_database_members`，立刻生效。[確認]（以 rag_allowed 為例）其他資料表待 Codex 確認。 |
| 跨帳號或跨庫藏的快取污染 | 不做伺服器權限快取就不存在。瀏覽器端的 TanStack Query 在換帳號時會 `queryClient.clear()`，見 `providers.tsx:33`。[確認] |
| XSS | **[推測]** `@supabase/ssr` 的 session cookie 要讓瀏覽器 client 讀得到，所以不是 HttpOnly；XSS 可以偷走 refresh token。這是 Supabase SSR 的既有取捨，要靠 CSP 和避免 `dangerouslySetInnerHTML` 降低風險。 |
| CSRF | **[推測]** 風險低。API 用 JSON POST，cookie 為 SameSite=Lax，跨站的 fetch 不會帶 cookie。cookie 的實際屬性待測。 |
| 不該放進 JWT 或快取的資料 | 客人個資、聯絡方式、金額都不能放。如果要放角色和庫藏 ID，可以接受，但要接受 3.2 說的延遲。 |
| 必須即時驗證的操作 | 帳號與權限管理、刪除或批次刪除、結算與匯出、成本與利潤。建議這些路徑保留 `getUser()`，或比對 `session_id` 與 `auth.sessions`。 |
| RLS 是最後一道防線 | 是，而且已經是唯一真正擋得住直接連資料庫的一道（見 3.1）。前提是不使用 service role。Codex 要盤點哪些 API 用了 service role。 |

---

## 5. 「Access Token 到期可自動續期」這個說法

> Access Token 到期時，只要 Refresh Token 與登入工作階段仍然有效，且刷新流程正常，使用者就可以自動取得新的 Access Token，不需要重新登入。

**成立 [確認]**，條件如下：

- **refresh token 只能用一次** [確認]。同一個 token 超過 10 秒寬限期後還被重複使用，整個 session 會被終止。
- **session 沒有被終止。** 會終止 session 的情況 [確認]：
  - 使用者登出。
  - 改密碼或其他安全相關操作。
  - 閒置逾時或達到最長存活時間（這兩項需要 Pro 方案）。
  - 啟用「單一裝置登入」時，在別的裝置登入。
- **cookie 還在瀏覽器裡。**
- **刷新請求能送到 Auth 伺服器。**

**例外情況：**
- 兩邊同時刷新觸發重複使用偵測（見 3.3）。
- 使用者清除 cookie。
- 管理者刪除帳號。
- 網路中斷時刷新失敗：supabase-js 是否保留 session、之後重試，[待測]。

**本專案是否已經做到 [確認]：**
- proxy 每個請求都會驗證並刷新，再把新 token 寫回 request 和 response 的 cookie。寫法符合官方指南的三項要求（`middleware.ts:41-55`）。
- `server.ts` 在 Server Component 裡寫不了 cookie 時會略過，交給 proxy 處理，這也是官方寫法。
- 瀏覽器分頁隱藏時，自動刷新會暫停，回到分頁時再檢查 [確認]。所以裝置休眠後醒來，第一個請求會由 proxy 刷新。
- **[待測]** 多分頁同時醒來，加上 TanStack Query 一次送出多個 API 時的刷新競態。

---

## 6. 建議架構與優先順序

| 優先 | 項目 | 需改程式？ | 預期效果 |
|---|---|---|---|
| 1 | 確認 Vercel 函式區域與 Supabase 區域一致，不一致就把 Vercel 函式區域改成 Supabase 所在區域 | 否（Vercel 設定或 `vercel.json` 的 `regions`） | **[推測]** 正式站每個來回從 150–250 ms 降到 5–20 ms，影響全站 |
| 2 | 確認 JWT 簽章演算法，是 HS256 就到 Supabase 後台改成 ES256 | 否 | proxy 的 `getClaims()` 改成本機驗證，每個請求省 1 次 Auth 請求 |
| 3 | 拆分 Server-Timing（auth.user、auth.profile、proxy） | 是，很小 | 量得出真正的瓶頸 |
| 4 | `requireApiUser()` 改用 `getClaims()`；第 4 節列出的敏感操作另外提供 `requireApiUser({ fresh: true })`，保留 `getUser()` | 是 | 每個 API 省 1 個依序來回 |
| 5 | 拿掉助理路由的依序 recheck | 是 | 助理查詢省 1 個來回 |
| 6 | （可選）角色和庫藏合併成一個 RPC | 是，加 migration | 少 1 個請求，時間影響小 |
| 不建議 | 伺服器記憶體權限快取、Redis、自建 userKey | — | 見 3.2 |

必要修改的檔案：`src/lib/api/server-auth.ts`、`src/app/api/assistant/route.ts`、`src/lib/api/server-timing.ts`。另外是 Vercel 專案設定或 `vercel.json`。只有做第 6 項才需要新的 migration。

## 7. 效能目標評估

| 項目 | 目標 | 判斷 |
|---|---|---|
| 身分驗證 5–100 ms | 合理，但**只在 Vercel 與 Supabase 同區域時**。getClaims 本機驗證約 1–5 ms，角色與庫藏 1 個同區域來回約 10–30 ms，合計約 20–50 ms。從 localhost 連到遠端區域時，物理上做不到。 |
| 權限取得 5–100 ms | 同上，同區域時 1 個來回就夠。 |
| 助理一般查詢 300–500 ms | **[推測]** 同區域時可以達到。主要時間會落在回答本身的資料查詢。 |
| 助理跨領域查詢 500–800 ms | **[推測]** 可以達到，看回答需要幾次依序查詢。 |
| 助理開啟 100 ms 內 | 同區域、熱啟動時可以：getClaims 加 1 個來回。**冷啟動做不到**，冷啟動本身常常就超過 300 ms。 |

估算依據：同區域的資料庫來回一般在個位數到 20 ms，跨洲在 150 ms 以上。這是一般網路經驗，[推測]，要在 Vercel 上實測。

## 8. 測試與驗收方案（給 Antigravity）

1. **基準量測。** 在 Vercel 預覽環境量測，不要用 localhost。拆分後的 Server-Timing 每個 API 各量 20 次，記錄 p50 和 p95，並把冷啟動和熱啟動分開。
2. **簽章確認。** 看 access token 的 header 欄位 `alg`（只看 header，不看 payload），或看 `/auth/v1/.well-known/jwks.json` 有沒有公鑰。
3. **撤權測試。** 每一種情況都分成「經過 API」和「瀏覽器直接連 PostgREST」兩條路徑，記錄多久後被擋下：
   - 登出（只登出這個裝置和全部登出）
   - 停權
   - admin 降成 staff
   - 移出庫藏
4. **自動續期測試：**
   - 把 JWT 時效暫時設短（例如 5 分鐘），持續操作跨過到期時間，不能被登出。
   - 多分頁同時醒來。
   - 到期瞬間同時送出 5 個 API。
   - 斷網後恢復。
5. **跨帳號測試。** 同一個瀏覽器換帳號後，TanStack Query 的快取不能殘留上一個帳號的資料。
6. **回歸測試。** `npm test`、`npx tsc --noEmit`，以及現有的 `tests/assistant-api.test.mts`、`tests/server-auth.test.mts`。

## 9. 是否建議執行

建議執行，但**順序很重要**：

1. 先做第 6 節的第 1、2 項。都只是設定，不用改程式，而且效果可能最大。
2. 再做第 3 項的計時拆分，重新量測。
3. 最後依量測結果決定第 4、5 項。

不建議做方案 C 的伺服器權限快取，也不建議導入 Redis。

---

## 10. 第二輪：回應東東〈三方審查對照〉

這一節只回應「修正」與「待確認」兩類項目，已有共識的部分不再重述。本輪同樣沒有修改程式，也沒有連線正式資料庫。

### 10.1 第 3.2 節修正 (a)「API 改用 getClaims() 不會讓時間窗變長」：同意，並補一個邊界

**同意的部分**

瀏覽器直接查表的路徑，權限是由 RLS 決定的，和 API 用哪一種 JWT 驗證方式無關。證據如下：

- `src/components/orders/EditOrderAmount.tsx:80-90` 在瀏覽器直接查 `orders` 和 `order_items`。
- 這兩張表的 select policy 都只看兩件事（`20260904030812_share_inventory_between_accounts.sql`；`order_items` 則經由 `orders` 判斷）：
  - `owner_id = private.current_inventory_owner_id()`
  - `my_role() = 'admin'`
- `current_inventory_owner_id()` 每次查詢都即時讀 `profiles`，見同一檔案第 116 行。

所以「角色或成員異動」在這類路徑上本來就是即時生效的，API 改成 getClaims 不會讓它變慢。原報告 3.1 用 `products.ts:59` 當例子，這裡改用 `EditOrderAmount.tsx`：它讀的是訂單明細，比較能說明問題。

**補充的邊界：時間窗要分兩種看**

| 時間窗種類 | 直接查表（RLS） | 只走 API 的路徑（service role、管理員帳務彙總） |
|---|---|---|
| 權限異動（角色、成員） | 即時生效 | 即時生效（目前沒有 custom claims，權限不在 JWT 裡） |
| 登出或停權（session 撤銷） | access token 到期前**本來就有**時間窗（RLS 只看 `auth.uid()`，不查 `auth.sessions`） | getUser 會回 `session_not_found`，時間窗關閉；改成 getClaims 後**最多開到 token 到期**（預設 1 小時） |

證據：`@supabase/auth-js` 2.112.4 的 `lib/error-codes.d.ts` 有 `session_not_found` 這個錯誤碼。

結論：修正 (a) 成立。唯一會變長的是「session 撤銷 × 只走 API」這一格。這和原報告第 6 節第 4 項的 `requireApiUser({ fresh: true })` 一致：service role 和帳務路徑保留 getUser，其餘改 getClaims。

### 10.2 第 3.2 節修正 (b)「並行重檢等於開頭檢查」：同意，撤回原報告 3.4 的「並行」選項

`Promise.allSettled` 讓 `allowed()` 在回答一開始就讀權限，讀到的時間點和前置檢查相同。重檢存在的理由是攔下「回答期間被移出」的情況，並行做就失去了這個作用。原報告 3.4 寫「或改成與回答同時進行」是錯的，撤回。

同意東東的方案：拿掉前置 access 檢查，只保留一次事後重檢，並把預期角色併進同一個 RPC。附三個實作條件：

1. **成本**
   - 狀態為 ok 的回答會多一次串行往返。這是取捨，要用 Server-Timing 的 `access` 段量化。
   - 開場請求（沒有問題）維持不重檢。
2. **RPC 簽章**
   - 新參數要寫成 `p_expected_role text default null`，海報搜尋服務等現有呼叫者才不會壞。
   - Postgres 改參數清單等於新增一個 overload。舊的 `poster_search_allowed(uuid)` 必須在同一個 migration 裡 drop，否則不帶第二個參數的呼叫會同時符合兩個版本，PostgREST 會回 PGRST203（無法選擇函式）。
   - drop 之後要重新 `revoke` 和 `grant`。
3. **與本機現況的差異**
   - 本機尚未提交的 `src/app/api/assistant/route.ts` 目前是「並行 `allowed()` 加上事後 `recheck`」，前後共兩次。
   - 採用此方案時要改成只剩事後一次。
   - 這兩次並不重複：答案查詢走 RLS（讀 `profiles`），`rag_allowed` 另外檢查 `inventory_database_members`，見 10.3。

### 10.3 移出成員 bug：原報告沒有涵蓋，確認成立，同意列為 P0

原報告只看了驗證流程，沒有看成員異動函式，所以漏掉了。以下是驗證結果。

**函式內的執行順序**

`public.update_inventory_database_access` 的最新定義在 `20260921080639_per_inventory_qr_destination_url.sql`，依序執行：

1. 重設 `profiles.inventory_owner_id = profile.id`，條件是 `not exists (該使用者在 membership 裡)`。
2. `delete from inventory_database_members where user_id <> all(p_owner_ids)`
3. insert 新成員。
4. 依 membership 回填 `profiles`。

**為什麼被移出的人重設不到**

- 第 1 步執行時，被移出的人**還在** membership 裡，`not exists` 為假，所以沒被重設。
- 第 2 步才刪掉他的 membership。
- 第 4 步是 join membership，也碰不到他。
- 結果：他的 `profiles.inventory_owner_id` 仍然指向原庫藏。

**影響**

- 商品、訂單、客戶、結算的 select policy 都以 `current_inventory_owner_id()`（讀 `profiles`）判斷，結算的 insert policy 也是。被移出的人在瀏覽器裡仍然可以讀取，結算還能新增。
- 但 `private.rag_allowed`（`20261221032357_inventory_assistant.sql`）另外要求 membership 存在，所以 AI 助理會拒絕他。
- 結果是兩邊行為不一致：助理說沒有權限，訂單頁卻打得開。
- 這個 bug 和 JWT、getUser、getClaims 都無關，任何驗證方式都擋不住。

**修正方向（本輪不實作）**

- 把「重設」移到 delete 之後執行。
- 另外寫一支一次性的資料修復。

**待確認（需要使用者在正式資料庫執行唯讀查詢）**

目前已經有多少人受影響：

```sql
select p.id, p.inventory_owner_id
from public.profiles p
where p.inventory_owner_id <> p.id
  and not exists (
    select 1 from public.inventory_database_members m
    where m.user_id = p.id and m.inventory_id = p.inventory_owner_id
  );
```

### 10.4 signOut scope：原報告沒有涵蓋，確認

**事實**

- `src/components/settings/SystemSettings.tsx:104` 呼叫 `createClient().auth.signOut()`，沒有帶參數。
- auth-js 2.112.4 `GoTrueClient.js:3405` 的預設值是 `{ scope: 'global' }`。
- 所以按一次登出，會撤銷這個帳號在**所有裝置**上的 refresh token。

**其他裝置上會發生什麼**

- 目前會出現不一致：API 路由用 getUser，立刻回 401；瀏覽器直接查表的部分則要等 access token 到期（最多 1 小時）才失效。
- 如果 API 改成 getClaims，上一點的不一致會消失：兩邊都等到 token 到期才失效。這和 10.1 的表格一致。

**嚴重度**

低。global 是比較保守的預設值，不算安全漏洞，屬於產品行為。

**待確認（產品決定）**

登出按鈕預期的行為是「只登出這台裝置」還是「登出所有裝置」。建議：

- 一般登出按鈕用 `scope: 'local'`。
- 另外提供「登出所有裝置」按鈕，用 `global`。

### 10.5 原報告需要修訂的地方

- **3.1**：例子從 `products.ts:59` 改為 `EditOrderAmount.tsx:80-90`，並以 10.1 的表格取代原本的「時間窗」說法。
- **3.4**：刪掉「或改成與回答同時進行」，改為 10.2 的方案。
- **第 6 節優先順序**：
  - 最前面插入「移出成員 bug（P0，與效能無關）」。
  - signOut scope 放到最後，等產品決定。
