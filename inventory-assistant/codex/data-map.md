# M6 第一輪資料與權限盤點

2026-12-22。依工作區 migration 至 20261222104152、src/app/api、src/lib、src/types/database.types.ts 與 dashboard-navigation.ts 盤點。資料庫實際版本未知。以下「隔離」指虛構資料能執行，所有新查詢在現行網站均未啟用。正式連線、欄位權限和實際資料品質均未實測。

## 授權與資料邊界

- 現行入口 src/app/api/assistant/route.ts 以 src/lib/api/server-auth.ts 的 requireApiUser 取得登入者、my_role 及 profiles.inventory_owner_id。20260904030812 對 products、customers、orders 等設有同庫或 admin 讀取政策。20261221032357 的 private.rag_allowed 排除匿名、檢查庫存在，非 admin 另驗當前庫和 inventory_database_members。沿用 20261221153123 的 poster_search_allowed 重驗。即使是 admin，查詢仍須限定單一 owner_id。明細透過已授權父鍵限制。
- 既有頁面可用不等於所有欄位可提供給助理。session.ts 取伺服器 Reader 身份、會話、庫、權限版本、grants 和 verified，和 report.ts 的 requirements 取交集。這些是隔離權限模型，尚未和正式角色建立映射。未登入 401、拒絕 403、重選或逾時 409、未支援 422、讀取異常 503。無匹配回 empty，已知庫存 0 仍顯示商品。
- isolated.mjs 使用記憶體 PGlite，建庫者只負責準備試料和模擬變更。讀取以 m6_reader 執行，只有 SELECT。身分由測試程式設定，RLS 以 actor、inventory 及領域限制，SQL 綁定參數。測試用設定不具備 JWT 認證能力，不可對外開放。正式 Reader 需使用本人 Supabase client、重驗會員與資料投影，不可使用 service role。授權與資料錯誤不可回傳原始例外。
- 只保存短期物件引用，不存客人問題或查詢結果。禁止模型、向量索引、URL、記錄、瀏覽器儲存接收個資、訂單與財務。來源為程式固定文字，訂單明細可用不透明引用重查。尚無詳情連結。商品文字、作品別名與文件的語意檢索待核准來源後另測。

## 領域矩陣

表內的 API 路徑相對於 src/app/api。所有隔離項目均先限定庫別，再用物件 ID 關聯。執行案例見 session.test.mjs。

| 領域與證據 | 限制與輸出 | 狀態與驗法 |
|---|---|---|
| 客人、客戶搜尋、customer-name、orders，20260910035626、20260923023701 | customers.id → orders.customer_id。名稱僅找候選，重名顯示客人序號，選擇後查 SKU、件數、付款進度或未寄送清單。不回姓名、暱稱、電話、地址、備註。 | 隔離。小晴兩筆分選，跨庫第三筆不可見。customer_identity_key 缺聯絡方式會退回姓名，不能據此合併。多個客戶 ID 是否有同一人證據待確認，序號僅供試料選擇。 |
| 訂單、訂購、配單，orders、order-fulfillment、bundle-claims、20261020033449 | orders.id → order_items.order_id，claim_submission_id 與 bundle_claim_order_id 互斥且各唯一。只計有效正式單，排除 deleted_at 和 cancelled。用訂單與明細主鍵去重，衝突拒算。回 SKU、件數、狀態、當日筆數。 | 隔離。測同號異來源、重複列、轉單衝突和台北日界。未轉單的表單、配單確認、未映射商品與履約缺項不可當成實體庫存。獨立查確認狀態尚無 action。 |
| 付款，claim-payments、bundle-claims、20261002074613、src/lib/accounting.ts | 訂購以 claim_submission_items 及 claim_submission_payments 核對，配單依 confirmed、total_amount 與 bundle_claim_payments 全額紀錄。只回應付、已付、逐單非負餘額和 TWD。 | 隔離使用已整理整數 due、receipts，無記錄才採手動付清，超付不抵別單。測部分入帳及手動狀態衝突。真實一般單折扣、運費、退款、分位精度及付款明細去重須另驗，不能直接套用試料計價。 |
| 預購與叫貨，claim-forms、claim-procurement GET、docs/procurement-rounds.md、20261115064319、20261117062627 | forms + procurement。get_claim_procurement 固定 owner、form、round、history_page。current.productTotals 的 paidQuantity 為本批，quantity 減 paidQuantity 為未付件數。上一批取同表單 history 第一筆再查 selected.closed，核對批次與時間，僅回 SKU、工藝、數量。 | 隔離與 RPC 模擬。T1 可叫 3、未付 2，T2 可叫 1，T1 上批 OLD-01 共 6。試料無結單時間，回查詢時間。實際 RPC 轉接器排除客戶與金額，另跑原 migration 測試。無上批不回零。 |
| 商品、作品，products、assistant、src/lib/poster-search、20261222002202、20261222104152 | products.owner_id、未合併產品、work_id → works 多語標題。既有 search_poster_inventory 含所有分類，結果卡 20 筆，統計涵蓋全部。隔離回 SKU、分類、實體 stock、單位、種數。 | 測吊飾與海報、徽章和鑰匙圈、零庫存、庫存變更、24 筆續頁。正式商品單位與版本群組鍵待核對，product.variants 關閉。可售量、預留和移動紀錄需另核 src/lib/product-reservations.ts，不能從 stock 推導。 |
| 作品角色、帳號角色 | 未找到經核實的作品角色關聯表，private.work_genres 是類型。實際搜尋只能標示名稱命中。 | 隔離小藍依 R1、R2 以及作品和商品關聯消歧。回作品名或已確認角色名。實際角色 action 關閉，不用職員角色代替。 |
| 飯製、預購，fanmade、20261220141012、20261222104152 | 既有來源判定依 inventory_kind、同庫 fanmade_details 或國家飯製／飯制。products + origin 只回現貨商品和分單位統計。 | 延伸試料驗證來源旗標，原 sample 缺旗標時停用。預購需求、預計到貨與可售分開，未開放預計到貨。 |
| 儲位，locations、src/lib/location-storage.ts | products + locations，同庫 product_location_stocks.product_id、location_id → 儲位。只回名稱與配置數量，不加入商品總數。 | 延伸試料有儲位才開。真實儲位調撥與移動歷史未驗。 |
| 包貨與出貨，packing、20261217074949、20261217080837 | orders + packing。未包取 quantity 減 packed_quantity，不再加 scanned_quantity 或 packing_package_items。待包清單另需付款授權，限付清且 pending 或 packing。未寄送含尚未付清以及已包未寄。 | 測部分完成、付款與出貨分離。另跑包貨與加購 DB 測試。加購和多包裹尚未接 M6。 |
| 結帳、攤位、財務，checkout/summary、accounting、settlements、inventory-costs、src/lib/stall-sales.ts | 今日攤位只計特定來源、paid、packed/shipped 且未刪除。accounting 使用雙月 get_financial_period_preview，settlements 讀快照。settlements + revenue 只回上一完整雙月、單筆快照營收和幣別。 | 延伸試料測跨庫與無權限。finance.period、finance.unsettled 尚缺核准的結帳定義與 settlement_orders 篩選，停用。成本、利潤、分潤、修訂備註均排除。 |
| 其他業務，print-labels、product-images、inventory-databases、account、settings、push、line、public、bundle-campaigns、bundle-menu | product_qr_labels.status、printed_at 可待審，不取 token。庫藏清單僅用於授權。沒有已核准的通知歷史、文件索引、標籤狀態或活動查詢 action。 | 不開放。不得透過公開表單、外部服務或列印寫入取得資料。排除登入憑證、驗證碼、推播端點、綁定、內部日誌、圖像與標籤辨識。 |

## 待整合條件

第二輪讀 Claude 與 QA 交付後，接上受限 Plan、既有商品委派、詳細來源重驗、取消、切庫清空與瀏覽器驗收。正式適配需逐領域驗證欄位授權、同庫 RLS、完整分頁及快照一致性。隔離庫會在同一次讀取擷取所需領域的全量試料再分頁，未做大資料量效能保證。續頁若資料變更須重新查詢。沒有新 migration 需要套用。
