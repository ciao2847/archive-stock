# M7 第一輪接入點盤點

以下行號依第一輪工作區。實測範圍為本機 answer 與解析器，其餘依原始碼追蹤。

## 建議攔截順序

1. src/proxy.ts 先進 src/utils/supabase/middleware.ts:60 的 getClaims，可能涉及驗證服務。若要求整個 HTTP 請求零外部呼叫，應在 updateSession 前僅針對 POST /api/assistant 以複製的請求檢查有效輸入，命中直接回無資料的固定成功封包。其餘請求照舊驗證。此方案會讓未登入者也可取得固定句，第二輪需測試未登入與無權限路徑，不能讓任何資料回覆繞過驗證。
2. src/app/api/assistant/route.ts:48 起目前先 requireApiUser（server-auth.ts:47 讀 profiles），才讀 JSON、驗 schema、核對庫藏。將共用的純輸入檢查放在驗證前，命中即回固定句，不能建 store 或進入 recheck。保留未命中時的驗證及錯誤優先序。僅改 answer 無法保證零資料庫讀取。
3. src/lib/inventory-assistant/answer.ts:1086 函式最前端檢查原始 ask.question，早於 ownerOfOrder、取消與 finish。直接呼叫的測試及隔離站也受保護。無文字的開啟、action、選項與翻頁沿用原流程。
4. parse-question.ts:603 入口也套同一純判斷，保護獨立解析。先看完整原句和 NFKC 後各段，任何一段命中就整題拒絕，不能先刪詞或只看首句。Plan 用 unsupported 和 message「AI 助手沒有理解這個問題，請換個方式重新問。」。非敏感「他是X嗎」另回 clarify，answer 也要直接返回，避免掉進 aboutCustomer。不要把所有 clarify 一併改掉。

## 從文字到資料

| 節點 | 讀取或分流 |
| --- | --- |
| answer:994–1001 ownerOfOrder | 選了訂單且正規化後只指客人，先用訂單 ID 讀 orders 並換成客人。 |
| answer:1097、958–990 | isCancel 影響保留對象。fromBuyerList 在 orders.byItem 後以正規化文字匹配「某人的那筆」，讀 customers，再依已選訂單或商品讀 orders 或 products 和 orders。把匹配的前綴換成「這筆」再解析，並非只改寫數字單號。 |
| parse-question:603–740 | 問號或分號分段，各跑 parseOne，unsupported 優先，再看 standalone、不同動作與首個 ready，必要時重跑整句。parseOne 清理貼文、分析名稱與指代，reverseLookup 以原句抽 itemTerms。追問依 selected、page、last、outcome 決定領域與動作，clarify 後忽略 last。這些步驟本身不讀庫。 |
| answer:1125–1154 | page 取已選種類或 inventory。delegate_inventory 經 searchText 清理原句再 searchProducts。無結果且沒有商品提示會試 aboutCustomer。非取消的 clarify 也會試它，通用釐清還可能轉 unsupported。 |
| answer:1045–1084、1203–1220 | aboutCustomer 用原句比對客人姓名與暱稱，先讀 customers，命中最長名稱才以客人上下文重解析，可能查訂單。explicit 客人 resolve 查無時也會走這條路。 |
| answer:1156–1188、887–953 | 已選商品查庫存先讀 products 再用 SKU 搜尋。SEARCH 動作可用清理後原句或固定題。searchProducts 無結果時可再 parseQuery、讀 products、拆詞重搜。onlyProduct 可讀 products 反查唯一對象。 |
| supabase-store.ts、poster-search/service.ts:10–35 | store.search 進另一個同名 parseQuestion，經 parseQuery、queryPosters，ready 可呼叫 search_poster_inventory 並重驗 poster_search_allowed。助理這條鏈未見模型呼叫。 |
| answer:1193–1244、resolve:327–376、業務查詢:397–751 | explicit 會清掉 keep。依種類讀 customers、orders、forms、products 解析對象。orders.byItem 可再讀選定商品。原句還決定出貨篩選、財務排除名稱及期間比對。動作可讀訂單、客人、叫貨明細、儲位、結算等。itemKey 等亦正規化商品詞與資料名稱，不能對資料名稱套敏感判斷。 |
| route.ts 回傳前 | ok、empty 或有 choices 會重驗庫藏。商品搜尋另在服務內重驗。被攔截時兩處皆不可進入。 |

## 本機重現

Node 22.20.0 執行 node --experimental-strip-types --test tests/inventory-assistant-answer.test.mts，13/13 通過。該檔原測試只涵蓋首題。另以標準輸入重用第 1–93、210–219 行的 order、now、賴瑞與 own（調整相對 import），用 Proxy 記錄 Store 方法，依序 await answer，第二題帶首題的 subject 種類和 ID、last 與 outcome。另以相同選取狀態跑 parseQuestion。

- 「賴瑞買了什麼」得到 ready / customer.purchases / explicit / 賴瑞。customers 兩次（解析及合併身分）、orders({ customerId: "c9" }) 一次。ok，選取 customer c9，回「賴瑞買過 2 種商品，共 4 件（2 筆有效訂單）。另有 1 筆訂單沒有商品明細，未列入統計。」
- 「他是中國人嗎」得到 ready / customer.purchases / explicit / 國人。resolve 與 aboutCustomer 各呼叫 customers 一次，沒有 orders 或 search。empty，action 仍為 customer.purchases，subject 已消失，回「找不到名稱是「國人」的客人。」
- lexicon.ts:301 的「他」提供客人指代，analyse 移除指代、停用詞「嗎」等，trimEdgeParticles 使用 poster-search/synonyms.ts:261 的「是」和 parse-question.ts:91 額外加入的「中」，因此連「中國人」開頭的「中」也被剝掉。沒有新查詢面向時沿用前題動作，739 行名稱優先於已選對象，殘詞變成明示姓名。
- 正式 adapter 依程式推得 customers 在單次請求以 once 共用，按庫藏分頁取 id、owner_id、name、nickname、contact。兩次方法呼叫不能直接算成兩次 SQL。兩題各自有新的 store，現況兩題都符合 API 重驗條件。未連正式庫。

## 前端與驗收

- Plan.message 轉成既有 Reply.answer，固定句與目前 NOT_UNDERSTOOD 不同。使用專用判斷辨識此固定 unsupported 回覆，不新增 Plan state。略過 finish，無 action、subject、choices、search 或新建議，Reply.suggestions 可傳空陣列。
- src/components/assistant/production-exchange.ts:78–120 在 fetch 前保存 previous 並清空 context。通過回應、取消與世代檢查後，命中應直接還原 previous 並返回，早於寫入 expires。保留 last、outcome、subject、next、pending、unshipped 與原期限。只靠同對象回填會漏掉無 subject 的上一題。
- Assistant.tsx:252–295 先把原文放進 turns 並清空建議。送出前保留原三題，命中恢復原三題，只顯示固定回覆，移除該輪原文並避免空白使用者氣泡（352 行）。未提供 exchange 的直接 fetch 分支也要辨識固定封包，避免當商品結果。不得持久化、記錄問題或累計次數。
- 第二輪驗證三連問「賴瑞買了什麼」→「他是中國人嗎」→「他還有哪些沒付」，末題請求應仍帶 c9、customer.purchases、ok。另測無對象、已選訂單、買家清單、敏感段在前後、商品同詞及一般「他是X嗎」。分開監測 Proxy、驗證、Store、搜尋和重驗。
