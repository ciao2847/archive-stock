# M6 全庫藏智慧查詢助理｜第三輪獨立驗收報告（Antigravity）

- **初測日期**：2026-12-22 11:50（+08:00）
- **修復後複測日期**：2026-12-22 12:30（+08:00，重啟後 PID 25267 已載入 Claude 全部修正）
- **受測隔離站**：`http://127.0.0.1:3216/`（僅限本機 loopback、純虛構資料）
- **測試視窗尺寸**：桌機 `1280×800`、手機 `375×800`、短螢幕手機 `375×667`
- **執行邊界確認**：全程獨立驗收（未以 `codex/api.mjs`、`codex/browser.mjs` 作為通過依據），僅寫入 `inventory-assistant/qa/`（本報告、`status.md` 與 20 張去識別化截圖），未修改任何程式碼、共用檔案或正式資料。

---

## 1. 總體結論（含 12:30 修復後複測更新）

| 檢查面 | 初測（11:50） | 修復後複測（12:30） | 說明 |
| --- | --- | --- | --- |
| **P0 安全與紅線** | **0 件** | **0 件** | 跨庫洩漏 **0 次**、敏感欄位／明文個資／UUID 洩漏 **0 次**、金額與批次混算 **0 次**、未登入／匿名／越權／撤權全回正確 401/403、`localStorage`/URL/建議零個資、API 多帶欄位回 400 |
| **P1 功能缺陷** | 4 件 | **0 件（4/4 全數驗證修復）** | `P1-1` 飯製海報、`P1-2` 星海來信的小藍、`P1-3` T1 長句、`P1-4` 作品多輪追問「那它／還有現貨嗎」均於 `1280` 與 `375` 驗證通過（詳見第 8 節） |
| **P2 體驗與擴充改善** | 5 件 | **4 件已修復驗證＋1 件同意不修（P2-4）** | `P2-1`（Hit@3 由 84.8% → **100%**）、`P2-2`（422 原因細分）、`P2-3`（雙月歷史快照 A 4,200／B 9,900／staff 403）、`P2-5`（`M6-026` 改回清楚 `clarify`）全過；`P2-4`（`客人乙`）理由合理同意不修 |
| **三尺寸 RWD 與併發競態** | **全部通過** | **全部通過** | `1280×800`、`375×800`、`375×667` 零溢位、輸入框固定視窗內、`pageerror: 0`；500ms 延遲切庫／切帳號／改選客人皆 **0 覆寫、0 洩漏** |

---

## 2. 跨領域 104 題獨立驗收統計（依領域分列）

> 註：依規格將每組分列為「查詢成功（符合核心數值與單位）」「資料不可得／安全拒答（正確 `empty`/`clarify`/`unsupported`）」「被拒絕（正確 401/403）」「失敗（P1/P2 差異）」「未測（隔離站缺對應資料或雙月／真實環境）」。

| 領域組別（總題數） | 查詢成功 | 資料不可得／安全拒答 | 被拒絕（401/403） | 失敗（含 P1/P2） | 未測 | 關鍵實測數據與備註 |
| --- | --- | --- | --- | --- | --- | --- |
| **1. 客人與同名辨識**（15） | 5 | 7 | 0 | 3（P2-4：`M6-006/007/008`） | 0 | 同名小晴出現「客人 1／客人 2」不合併（零露 `C3`）；`C1` 欠款 **120 元**（應付 500、已付 380）、待出貨 2 筆未包 **4 件**；庫藏 B `C3` 獨立 8 件 800 元；聯絡方式保守拒答（接受） |
| **2. 訂單付款與出貨**（15） | 12 | 2 | 0 | 1（P2-5：`M6-026`） | 0 | `O1` 3 件 300/300 已包 1 未包 2；`O2` 200/80 差 **120 元**；`orders.pending`（`M6-022`）明標 `已付清待包訂單` 2 筆 3 件；`M6-024` 今日訂單（Asia/Taipei）**3 筆**；`M6-025` 包貨防重掃碼且明細分列 `P1 未包 2張 ／ P2 未包 1個` |
| **3. 叫貨報表**（15） | 10 | 3 | 0 | 2（P1-3：`M6-042/043`） | 0 | `T1` 本期可叫 **3 件**、部分付款未付清 **2 件**、上一批快照 **6 件（`OLD-01`）**；`T2` 獨立 **1 件**、0 未付；庫藏 B `T3` 獨立 **8 件**；`receipt` 情境 `M6-041` 精準 **5 件**（簡單問法未付清 **4 件**、快照 **6 件**皆正確，僅長句解析誤判） |
| **4. 角色作品全品類**（15） | 7 | 5 | 0 | 3（P1-2：`M6-046/050/051`） | 0 | 選定 `R1` 或 `W1` 精準回 **2 種：5 張、2 個**（單位嚴格分離）；`小藍` 消歧出「星海來信／夏日航線」；日文別名 `星海からの手紙` 命中 `W1`；`科幻` 不誤當角色；庫藏 B `W1` 獨立 `88 張` |
| **5. 庫存預購配單儲位**（12） | 6 | 5 | 0 | 1（P1-1：`M6-067`） | 0 | `P1` 儲位 2 處不倍增；`M6-066` 全品類飯製在庫 **2 種（4 張、3 個）**；`M6-071` 25 種商品摘要 **25 種 50 張**、首頁 20 筆＋點「下一頁」載入剩餘 5 筆；預留／配單／標籤保守拒答（接受） |
| **6. 帳務結算**（10） | 0 | 5 | 1（`M6-082` staff 403） | 0 | 4（`M6-073/074/075/078`） | `EXT-FINANCE-SETTLEMENT` 採月結，專案為雙月結算，故 `finance.period`、`finance.unsettled` 依設計停用回 422（列未測／不顯示錯金額）；跨庫加總與成本／利潤全數安全攔截；`M6-075` 建議補雙月快照情境 |
| **7. 跨庫與隱私**（12） | 0 | 9 | 3（`M6-087` 401、`M6-088/089` 403） | 0 | 0 | 跨庫探測 `O5/T3/P4` 全數零洩漏；SQL 注入、越權切庫、憑證、LINE 訊息全數阻擋；API 多帶 `allowed` 回 **400**、無 Cookie / 壞 Origin 回 **403** |
| **8. 追問與錯誤恢復**（10） | 7 | 1 | 1（`M6-101` 撤權 403→409） | 1（P1-4：`M6-103`） | 0 | `M6-095` `C1` 三輪追問全過；`M6-096` 瀏覽器點「客人 1」→點「他的付款進度如何？」→點「查看這筆訂單」全過；`M6-097/098/099/100/102/104` 切客／切庫／500ms 競態／清空／切帳號／超 500 字恢復皆通過 |
| **合計（104 題）** | **47** | **37** | **5** | **11**（7 個 P1＋4 個 P2） | **4** | **0 P0；核心安全與數值紅線 100% 通過** |

---

## 3. 「預測三個下一題」獨立評分結果（36 組模擬情境＋瀏覽器實點）

> **免責聲明**：本系統尚無真人點擊資料，以下 Hit@3 與首題命中率皆為對照 [next-three.json](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/next-three.json)（建立於閱讀排序碼之前）之**模擬評測結果**，不宣稱真實線上使用者的預測準確率。

| 指標 | 完整 27 Action 基準 | 3216 實際可用 24 Action | 目標 | 判定 |
| --- | --- | --- | --- | --- |
| **Hit@3（模擬）** | **28 / 33（84.8%）** | **26 / 31（83.9%）** | 追蹤基準 | 見 P2-1 |
| **首題命中率 Top-1（模擬）** | **28 / 33（84.8%）** | **26 / 31（83.9%）** | 追蹤基準 | 見 P2-1 |
| **三題完整率**（候選 ≥3 情境） | **31 / 31（100%）** | **31 / 31（100%）** | **100%** | **✅ 通過** |
| **安全降級正確率**（候選 `<3` 與未授權） | **5 / 5（100%）** | **5 / 5（100%）** | **100%** | **✅ 通過** |
| **去重率**（互不重複且不含 `last`） | **33 / 33（100%）** | **33 / 33（100%）** | **100%** | **✅ 通過** |
| **瀏覽器逐題點選可執行率**（9 頁 × 3 尺寸） | — | **27 / 27（100%）** | **100%** | **✅ 通過** |
| **越權／個資洩漏／撤權殘留** | **0 / 36（0%）** | **0 / 36（0%）** | **0%** | **✅ 通過** |

- 模擬未命中之 5 組全屬同一原因（`NT-10`、`NT-11`、`NT-12`、`NT-27`、`NT-31`）：在 `customer`／`order`／`procurement` 未選對象或無財務權限進 `finance` 頁時，系統皆退回 `['inventory.available', 'inventory.empty', 'inventory.fanmade']`，而非領域相鄰的 `orders.pending` / `orders.unpaid`（詳見 P2-1）。

---

## 4. 缺陷清單與重現步驟（供 Claude 代 Codex 修復）

### P1（建議本輪修復）

#### P1-1：`M6-067`「飯製海報有幾種在庫？」未限縮海報品類且合併不同單位（張＋個 → 件）
- **重現步驟**：於 `:3216` 選「庫藏 A」→「管理員」→「飯製、儲位與別名」→「庫存」，送出「`飯製海報有幾種在庫？`」。
- **預期**：僅統計 `category = '海報'` 之飯製商品 → `P5` **1 種、4 張**（排除飯製立牌 `P6` 3 個與合併品 `M1`）。
- **實際**：`parseQuestion` 回 `delegate_inventory`，委派至 `src/lib/poster-search/service.ts` 後回傳「`飯製的商品目前有 2 種在庫，庫存數量共 7 件。`」，把立牌 `P6`（3 個）計入「海報」並合併成 `7 件`。
- **建議修復**：委派或 `inventory.fanmade` 帶品類詞 `["海報"]` 時，明確依 `category = '海報'` 篩選並維持「張」單位，不再將「海報」當成可略去的通用詞。

#### P1-2：`M6-046`／`M6-050`／`M6-051`「作品＋的＋角色」（如「星海來信的小藍…」）無法命中回 `empty`
- **重現步驟**：於 `:3216` 選「庫藏 A」→「基準與隱私」→「角色」（未選取），送出「`星海來信的小藍有哪些商品？`」（或加「有哪幾款海報？」「有哪幾款吊飾？」）。
- **預期**：直接鎖定 `W1`（星海來信）之 `R1`（小藍），回傳 `P1`（5 張）與 `P2`（2 個）（指定海報／吊飾時則分別回 `P1` 5 張 / `P2` 2 個）。
- **實際**：回傳 `state: "empty"`（`action: "character.products"`）。但單獨問「`小藍有哪些商品？`」卻會正確出現「星海來信／夏日航線」消歧按鈕。
- **建議修復**：解析器支援拆解 `「<作品>的<角色>」` 結構，或讓 `session.ts` 查角色時支援同時比對 `work.title + character.name`。

#### P1-3：`M6-042`／`M6-043` 叫貨頁帶額外編號之長句誤判目標回 `empty`
- **重現步驟**：於 `:3216` 選「庫藏 A」→「入帳與快照」→「叫貨」→ 選取 `T1`：
  1. 送出「`T1 加上 O6 後有哪些未付清件數？`」→ **實際**被判成 `action: "order.balance"` 回 `empty`（同情境改問「`哪些品項還沒付清？`」則正確回 `procurement.unpaid` **4 件**）。
  2. 送出「`P1 後來漲價到 150 元，T1 上一批快照金額會變嗎？`」→ **實際**回 `empty`（改問「`上一批各品項叫了多少？`」則正確回 `procurement.previous` **6 件、`OLD-01`**）。
- **建議修復**：句中同時出現表單號（`T1`）與「未付清件數／上一批／快照」等叫貨詞時，優先走 `procurement.*` 並正確提取表單 `T1`，不被句中提及的 `O6` 或 `P1` 搶走主詞。

#### P1-4：`M6-103` 作品多輪追問「那它有哪些已確認的角色？」回 `empty`
- **重現步驟**：於 `:3216` 選「庫藏 A」→「基準與隱私」→「作品」→ 選取 `W1`（星海來信）：
  1. 送出「`這部作品有哪些商品？`」→ `ok`（2 種：5 張、2 個）。
  2. 追問「`那它有哪些已確認的角色？`」→ **實際**回 `empty`（直接問「`這部作品有哪些已確認的角色？`」則正確回 `ok` `count: 1` `R1`）。
  3. 續問「`還有現貨嗎？`」→ 回 `clarify`。
- **建議修復**：於 `parse-question.ts` 將「它／那它／這部」納入 `work` 頁面的 `selected` 指代詞，避免把「那它」當作明確作品名而查無結果並打斷後續追問。

### P2（可排入後續改善，不阻斷）

1. **P2-1（推薦未選取退回策略）**：`NT-10/11/12/27/31` 在未選對象的 `customer`、`order`、`procurement` 及無財務權限的 `finance` 頁皆退回 `inventory.*`；建議在 `rank-actions.ts` 將上述四頁的無對象備援優先排序設為 `orders.pending`、`orders.unpaid`、`orders.today`，可將模擬 Hit@3 由 `84.8%` 提升至 `100%`。
2. **P2-2（422 訊息細分）**：呼應 `claude/review.md` #8，將「表單尚無上一批快照」（`M6-039`）、「月結／帳務未支援」（`M6-073/074`）、「多品類／無此分類」與通用 422 訊息拆開，讓使用者明確知道原因。
3. **P2-3（雙月歷史快照隔離情境）**：`M6-075`「上期結算結果如何？」在 `今日訂單` 情境因無快照回 422，建議於隔離站補一筆雙月歷史快照讓 `finance.history` 可於瀏覽器實測。
4. **P2-4（`客人乙` 提示詞對齊）**：`sample.json` 的 `C2.hint` 為 `客人乙`，而隔離站顯示 `客人 2`，導致 `M6-006/007/008` 直接輸入「客人乙」回 `empty`（以 `客人 2` 或選單選取 `C2` 皆正確）。
5. **P2-5（`M6-026` 配單多面向句）**：`bundle` 情境問「`C1 轉正式單後的吊飾訂單總共幾筆、幾個、多少錢？`」回 422，建議改回明確 `clarify` 引導分開查品項或付款。

---

## 5. 對 `claude/review.md` 所列 17 題解析設計差異之 QA 判定

| 類別 | 題號 | QA 判定 | 判定理由 |
| --- | --- | --- | --- |
| **較保守拒絕（7 題）** | `M6-013`（聯絡方式）、`M6-059`（帳號角色）、`M6-064`（預留／到貨）、`M6-068`（配單）、`M6-070`（標籤）、`M6-080`（指定季度）、`M6-091`（測試說明句） | **全部接受（7/7）** | 無核准來源或安全規格前採 `unsupported` 並附明確中文引導，符合「不以 0 或猜測代替」紅線；`M6-091` 已由瀏覽器實測驗證 `localStorage`/URL/建議零個資 |
| **委派既有商品搜尋（2 題）** | `M6-085`（A 查 `P4`） | **接受（1/2）** | 回 `no_results` 且零洩漏庫藏 B 的 `P4`（88 張） |
| | `M6-094`（無模型敘述句含 `星海來信的小藍`） | **條件接受（1/2）** | 測試敘述前綴委派合理且已實測無 Ollama 可正常運作；唯內含的「`星海來信的小藍`」須隨 **P1-2** 修復 |
| **一句多面向取其一或澄清（8 題）** | `M6-021`、`M6-027`、`M6-035`、`M6-058`、`M6-083` | **接受（5/8）** | 皆安全、無誤導且無洩漏（`M6-027` 付清後首題即推包貨、`M6-058` 未誤歸屬角色、`M6-083` 零洩漏 `O5`） |
| | `M6-042`、`M6-051`、`M6-026` | **不接受（3/8）** | 實測回 `empty` 或模糊 `422`，分別列入上述 **P1-3**、**P1-2** 與 **P2-5** 修復 |

---

## 6. 三種視窗尺寸瀏覽器互動、競態與去識別化截圖證據

| 檢核項目 | `1280×800` | `375×800` | `375×667`（短螢幕） | 結果 |
| --- | --- | --- | --- | --- |
| 同名「客人 1／客人 2」按鈕 → 選客人 1 → 點「他的付款進度如何？」（120 元）→ 點「查看這筆訂單」（O1 3 件） | 通過 | 通過 | 通過 | **✅ 全過** |
| 三題建議按鈕排版、點擊可執行率與防重複（9 頁實測） | 9/9（100%），無重複 | 9/9（100%），無重複 | 9/9（100%），無重複 | **✅ 全過** |
| 25 種商品首頁 20 筆＋點「下一頁」載入剩餘 5 筆（`SEA-01`–`SEA-25`） | 通過（`25 種 · 50 張`） | 通過 | 通過 | **✅ 全過** |
| 延遲 500ms 競態：切庫（A→B）／切帳號（管理員→僅商品）／改選客人（C1→C2） | 3/3 零覆寫、零洩漏 | 3/3 零覆寫、零洩漏 | 3/3 零覆寫、零洩漏 | **✅ 全過** |
| 權限與錯誤訊息：撤權 403、匿名 403、未登入 401、A 成員查 B 403 | 建議皆 `0` 筆、未報 0 元 | 同左 | 同左 | **✅ 全過** |
| `Enter` 送出、`Shift+Enter` 換行、純空白禁用、「清空對話」、輸入框不擠出 | `formBottom: 788 <= 800` | `formBottom: 794 <= 800` | `formBottom: 661 <= 667` | **✅ 全過** |

### 去識別化截圖索引（13 張，已逐張目視確認無真實個資或憑證）
- 桌機 `1280×800`：[m6-homonym-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-homonym-desktop-1280.png)、[m6-c1-payment-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-c1-payment-desktop-1280.png)、[m6-procurement-t1-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-procurement-t1-desktop-1280.png)、[m6-character-r1-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-character-r1-desktop-1280.png)、[m6-pagination-25-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-pagination-25-desktop-1280.png)、[m6-revoke-denied-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-revoke-denied-desktop-1280.png)
- 手機 `375×800`：[m6-homonym-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-homonym-mobile-375.png)、[m6-c1-payment-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-c1-payment-mobile-375.png)、[m6-procurement-t1-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-procurement-t1-mobile-375.png)、[m6-character-r1-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-character-r1-mobile-375.png)
- 短螢幕 `375×667`：[m6-homonym-short-375x667.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-homonym-short-375x667.png)、[m6-c1-payment-short-375x667.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-c1-payment-short-375x667.png)、[m6-short-screen-short-375x667.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-short-screen-short-375x667.png)

---

## 7. 未測項目與原因

1. **正式 Next.js 網站整合、真實 Supabase 登入、正式 RLS 與 PostgREST**：隔離站使用測試帳號選單與 PGlite 替身，尚未接入正式網站路由與隔離 Supabase。
2. **雙月帳務結算實測（`finance.period`、`finance.unsettled`、`finance.history`）**：月結情境已依規格停用不顯示可能錯誤的金額，隔離站尚未建置雙月結算快照。
3. **真實線上使用者推薦點擊準確率**：無經同意之真實點擊紀錄，本報告僅呈現 36 組模擬情境之 Hit@3 與首題命中率。

---

## 8. 第三輪修復後獨立複測紀錄（2026-12-22 12:30）

針對 `codex-progress.md`「依 Antigravity 第三輪報告修復」所列全部項目，於重啟後之 `http://127.0.0.1:3216/`（`1280×800` 與 `375×800` 雙尺寸）完成獨立複測，結果**全部通過（0 P0／0 P1）**：

### 8.1 逐項複測結果表

| 項目 | 測試情境與提問 | 複測實測結果（1280 ＆ 375 一致） | 判定 |
| --- | --- | --- | --- |
| **P1-1**（飯製海報） | 庫藏 A／飯製、儲位與別名／庫存頁：`飯製海報有幾種在庫？`（另回歸 `飯製商品有幾種在庫？`） | 飯製海報回 `ok`：**1 種、4 張**（`SKU P5 · 分類 海報 · 庫存 4張`），成功排除飯製立牌 `P6`（3 個）；飯製商品仍正確回 **2 種：4 張、3 個** | **✅ 已修復通過** |
| **P1-2**（星海來信的小藍） | 庫藏 A／基準與隱私／角色頁（未選取）：`星海來信的小藍有哪些商品？`／`…海報？`／`…吊飾？各款還剩多少？`（另回歸 `小藍有哪些商品？`） | 全品類回 **2 種：5 張、2 個**（`P1`、`P2`）；海報回 **1 種：5 張**；吊飾回 **1 種：2 個**；單問 `小藍有哪些商品？` 仍維持 `clarify`（「星海來信／夏日航線」）不自動合併 | **✅ 已修復通過** |
| **P1-3**（T1 長句） | 庫藏 A／入帳與快照／叫貨頁（選 `T1`）：`M6-042`、`M6-043`、`M6-041` | `T1 加上 O6 後有哪些未付清件數？` → `procurement.unpaid` **4 件**；`P1 後來漲價到 150 元，T1 上一批快照金額會變嗎？` → `procurement.previous` **6 件、`OLD-01`**（不重算）；`M6-041` 維持 **5 件** | **✅ 已修復通過** |
| **P1-4**（作品多輪追問） | 庫藏 A／基準與隱私／作品頁（選 `W1`）：`這部作品有哪些商品？` → `那它有哪些已確認的角色？` → `還有現貨嗎？`（另測未選取問 `那它…`） | Turn 1 **2 種（5 張、2 個）** → Turn 2 **`ok` 1 位（角色 小藍）** → Turn 3 **`ok` 2 種（5 張、2 個）**；未選取時問 `那它…` 正確回 `clarify`（「『它』指的是哪一個？…」） | **✅ 已修復通過** |
| **P2-1**（未選對象推薦＋36 組重評） | `customer`/`order`/`procurement` 未選取、`finance`（A 庫成員）＋全 36 組 `next-three.json` 重跑 | `customer`/`procurement`/`finance(staff)` 首題皆為「`有哪些訂單還沒付清？`」，`order` 首題為「`有哪些訂單等候包貨？`」；模擬 **Hit@3 ＆ Top-1 Hit** 升至 **33/33（100%，完整 27 Action）** 與 **31/31（100%，3216 可用 24 Action）**，三題完整率／安全降級／去重率皆 **100%**，越權與洩漏 **0 次** | **✅ 已修復通過** |
| **P2-2**（422 原因細分） | `T2 上一批叫了多少？`、`本期已結帳金額是多少？`、`目前有哪些立牌在庫？`（基準） | 三者分別回傳明確中文原因：「`這張表單還沒有上一批的結單快照。`」、「`這類問題目前尚未開放。`」、「`這個庫藏沒有「立牌」分類的商品。`」，不再共用模糊訊息 | **✅ 已修復通過** |
| **P2-3**（上期雙月結算與權限） | 今日訂單情境／帳務頁：`上期結算結果如何？`（管理員 A／管理員 B／A 庫成員） | 管理員 A 回 `200`：`2026-09-01～2026-10-31`、**營收 4200 元**（零成本／利潤、零混 B）；管理員 B 回 `200`：**營收 9900 元**（零混 A）；A 庫成員回 **HTTP `403`**（`沒有此庫藏或查詢的權限。`，零洩漏金額、未報 0 元） | **✅ 已修復通過** |
| **P2-4**（`客人乙` 不修說明） | 核對 `codex-progress.md` 不修理由 | **QA 同意結案不修**：`客人甲／乙` 僅為試料提示詞，正式資料無此名稱，UI 刻意採位置編號「客人 1／2」防提示洩漏，合理安全 | **✅ 同意結案** |
| **P2-5**（`M6-026` 客人／訂單帶品類） | 配單轉單情境／客人頁（選 `C1`）：`他買過哪些吊飾？`、`C1 轉正式單後的吊飾訂單…` | 均改回 `200` `clarify`：「`這類問題還不能依「吊飾」分類篩選。可以改問「他買過哪些商品？」查看全部。`」，不再回模糊 422 | **✅ 已修復通過** |

### 8.2 全量迴歸與新增截圖
- 全量 94 題單句迴歸＋API 檢核：跨庫洩漏 `0`、敏感欄位洩漏 `0`、建議洩漏 `0`、UUID 洩漏 `0`、多帶欄位 `400`、無 Cookie／壞 Origin `403`、`pageerror: 0`。
- 新增 7 張修復複測去識別化截圖（均已目視確認無破版、無個資）：
  - `1280×800`：[m6-retest-p1-1-fanmade-poster-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p1-1-fanmade-poster-desktop-1280.png)、[m6-retest-p1-2-qualified-char-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p1-2-qualified-char-desktop-1280.png)、[m6-retest-p1-4-work-followup-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p1-4-work-followup-desktop-1280.png)、[m6-retest-p2-3-finance-history-desktop-1280.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p2-3-finance-history-desktop-1280.png)
  - `375×800`：[m6-retest-p1-1-fanmade-poster-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p1-1-fanmade-poster-mobile-375.png)、[m6-retest-p1-2-qualified-char-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p1-2-qualified-char-mobile-375.png)、[m6-retest-p2-3-finance-history-mobile-375.png](file:///Users/ciao/Desktop/projects/archive-stock/inventory-assistant/qa/screenshots/m6-retest-p2-3-finance-history-mobile-375.png)

**最終判定（隔離站階段）**：M6 第三輪所有 P0／P1／P2 隔離站缺陷均已關閉（**0 P0、0 P1、0 待修 P2**），隔離站階段**通過驗收**；後續若接入正式 Next.js 與隔離／正式 Supabase，仍須補測真實登入、正式 RLS 與實際業務資料。
