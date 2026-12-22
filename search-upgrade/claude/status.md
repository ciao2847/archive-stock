# Claude｜M4 查詢解析狀態（第一輪）

更新：2026-12-21
範圍：只新增 `search-upgrade/claude/` 下的檔案。沒有修改共用檔、其他工具的目錄、`rag-start/`、套件、資料庫、UI 或設定。沒有連外部服務、模型或正式庫。

## 檔案

| 檔案 | 內容 |
|---|---|
| `parse-query.ts` | `parseQuery(question): ParsedQuery`：同步、純函式、無 I/O，型別取自 `../contract.ts` |
| `normalize.ts` | NFKC、空白、大小寫、不可見字元、異體字替換、切片段、頭尾助詞（無相依，詞表由呼叫端傳入） |
| `synonyms.ts` | 詞庫：異體字、來源、國家、尺寸、工藝、意圖片語、庫存、缺漏、拒絕詞、口語填充 |
| `parse-query.test.mts` | 69 項：README 基準（含記憶體評估器）、標準化、意圖、矛盾、隱私、注入、邊界 |
| `normalize.test.mts` | 6 項：標準化工具函式 |

## 匯入範例

```ts
import { parseQuery } from "../../search-upgrade/claude/parse-query.ts"; // 路徑依整合位置調整
import type { ParsedQuery } from "../../search-upgrade/contract.ts";

const parsed: ParsedQuery = parseQuery(question);
if (parsed.state !== "ready") {
  // clarify／unsupported：直接把 parsed.message 顯示給使用者，不要查資料庫。
} else {
  // parsed.intent、parsed.filters、parsed.keywords 交給 M5，在已授權的單一庫藏內篩選與統計。
}
```

`parseQuery("飯制目前有幾種在庫？")` 的輸出與 README 示例完全一致（有測試）：
```json
{"state":"ready","intent":"count_products","normalizedQuery":"飯製","keywords":[],"filters":{"originType":"fanmade","stockStatus":"in_stock"}}
```

## 解析流程

1. **驗證**：非字串、空白 → clarify；NFKC 後超過 500 字（以 code point 計）→ clarify。
2. **拒絕（unsupported）**：成本／進價／備註／客戶／電話號碼／圖片路徑等隱私、可售量（扣預留）、數量比較（大於 5、3 張以上）、跨庫藏、寫入操作（刪除、修改、匯出…）、明確的注入（「忽略…規則」、SQL 語句結構）。
3. **標準化**：NFKC（Ａ３→A3、ＫＲ－０２→kr-02）、移除零寬與雙向控制字元、空白合併、英文轉小寫，再做完整詞的異體字替換。
4. **引號保護**：「…」『…』"…" 內的文字原樣當作關鍵字，不拆解。
5. **先辨識、後移除**：缺漏（還沒填尺寸／工藝）→ 意圖片語（各有幾種、有哪些工藝、有哪些版本、幾種、幾張、還有嗎）→ 庫存（否定先判斷：沒有庫存在「有庫存」之前）→ 來源、國家、尺寸、工藝（長詞優先）、SKU。
6. **矛盾 → clarify**：在庫又缺貨；兩個國家、尺寸、工藝、SKU、來源（沒有「各有」時）；指定尺寸又查未填尺寸；兩種缺漏；「非飯製」等排除條件；「沒有工藝」語意不明；指代詞（這個、那張）卻沒有其他條件。
7. **關鍵字**：移除口語後剩下的片段**全部保留**，只去掉片段頭尾的助詞和單獨的欄位名詞（工藝、尺寸…），不會把未辨識的實質文字丟掉。
8. **不默認全庫**：沒有任何條件時回 clarify。例外是明確的全庫統計（「總共有幾種海報」）、各來源分組，以及全庫的工藝或版本清單。

## 支援詞

- **異體字**：飯制→飯製（「飯制度」不轉）、臺灣→台灣。不做單字全域替換，所以「限制」保持原樣。
- **來源**：飯製／飯製海報 → fanmade；官方／官方版／官方海報／正版 → official；來源未確認／未確認來源／來源不明 → unknown。**「非飯製」不會推定為官方**，會回 clarify。
- **國家**：韓國版／韓版、日本版／日版、台灣版／台版、香港版／港版、大陸版／陸版／中國版、馬來西亞版／馬版、北美版／美版，都轉成 COUNTRIES 的正式值。「日」「韓」單字太容易誤判，不收。
- **尺寸**：A3、A2、B2、B1、27×40（含 27x40、27*40、全形）。A17、AA3、A30 不會被誤判為尺寸。
- **工藝**（完整項目、長詞優先）：燙金、局部亮面、全部亮面、局部雷射、全部雷射、亮銀龍、霧面、壓紋、無工藝、亮膜、霧膜、水波紋、雷射。
- **SKU**：兩個以上英文字母加連字號（STAR-01、KR-02），或字母加兩位以上數字（KR02），一律轉大寫。
- **意圖**：group_by_origin（各有幾種／分別有幾種）> list_crafts（有哪些工藝、有幾種工藝）> list_versions（有哪些版本）> count_products（幾種、幾款、多少種）> sum_stock（幾張、多少張、庫存多少）> availability（還有嗎、有貨嗎、買得到嗎）> search。同時問「幾種」和「幾張」時回 count_products（結果本來就同時有種數和張數）。
- **庫存**：in_stock＝在庫、有庫存、有貨、現貨；out_of_stock＝沒有庫存、沒庫存、無庫存、缺貨、售完、賣完、售罄、沒貨、庫存為 0。「還剩幾張」「還有嗎」**不加**庫存條件，所以會包含零庫存（符合 README 對 F03 的要求）。

## 測試結果

| 指令（專案根目錄） | 結果 |
|---|---|
| `node --experimental-strip-types --test search-upgrade/claude/*.test.mts` | **75/75 通過** |
| `npm run typecheck`（`tsc --noEmit`） | 通過 |
| `npx eslint search-upgrade/claude` | 通過，0 警告 |
| `node --test search-upgrade/check.test.mjs`（共用試料） | 4/4 通過 |

**README 8 題手算基準**：把解析結果交給測試內的記憶體評估器（照 README 共同定義 v1：海報、未合併、任一飯製訊號、stock>0／=0、工藝完整項目），**8/8 符合預期**：
- A：飯制目前有幾種在庫 → 2 種、7 張（F01、F02）
- A：飯製總共還剩幾張 → 7 張（含 F03）
- A：飯製有哪些沒庫存 → F03
- A：韓國 A3 水波紋還有嗎 → K02、4 張
- A：蕾潔有哪些工藝 → 亮銀龍、水波紋，另 1 種待確認
- A：哪些海報還沒填尺寸 → J01
- A：飯製跟官方各有幾種 → 3／2／1
- B：飯制目前有幾種在庫 → B01、11 張

另外驗證了合併品 M01 和非海報 X01 不會被算進飯製。⚠️ 這個評估器只存在測試裡，用來驗證解析條件。**真正的授權、SQL 和統計還沒實作，也還沒驗證**，那是 M5（Codex）的工作。

## 限制

1. **頭尾助詞**：片段頭尾的「有、還、的、是…」會被去掉，所以「有你的夏天」會變成「你的夏天」。資料庫是用子字串比對，仍然找得到原片名，只是條件稍微變寬。要完全保留原文，可以加引號：「有你的夏天」。
2. **英文多字片名**：依空白切成多個關鍵字（system、crasher），用 AND 子字串比對，仍會命中同一部片。
3. **不支援**：OR（燙金或霧膜）、排除（非飯製、不是韓國）、數量比較（大於 5）、依國家分組，以及上下文指代（「那張還有嗎」要接續上一題）。這些都會回 clarify 或 unsupported，不會猜。
4. **詞庫範圍**：只收已確認的詞，例如霧面和霧膜不合併。試料裡的「亮膜、霧膜、水波紋、雷射」不在 `src/constants` 的 POSTER_CRAFTS 裡，要確認正式資料實際用哪些值。
5. **作品名剛好包含國家或工藝**（例如片名裡有「韓國」）會被拆成條件，引號可以避免。

## 待 Codex 統整的介面問題

1. **TS5097 工具鏈衝突**：Node strip-types 要求 import 路徑寫 `.ts`，但專案 tsconfig 沒開 `allowImportingTsExtensions`。目前 `parse-query.ts` 有兩處 `@ts-expect-error`（附原因），型別由 `typeof import("./normalize")` 補回，tsc、Node 和打包器都能通過。建議在 tsconfig 加上 `"allowImportingTsExtensions": true`（已經是 noEmit，所以可以開），之後就能移除這兩行。
2. **keywords 比對語意**：keywords 已轉小寫，請在 SQL 用 `lower()`，以參數化的 AND 子字串比對公開欄位（name、style_name、sku、country、poster_crafts、poster_size、preorder_item_name）。不要比對成本、備註或圖片。
3. **normalizedQuery 可能是空字串**：只有結構化條件時（例如「哪些海報還沒填尺寸」）會是空字串，屬於正常情況，UI 不要拿它當判斷依據。
4. **availability 不帶 stockStatus**：由 M5 依 stock 判斷「有／沒有」並回答。
5. **group_by_origin**：filters 不含 originType，但會保留國家、尺寸等其他條件，例如「韓國的飯製跟官方各有幾種」。
6. **官方判定**：解析器只輸出 `originType: "official"`。正式庫沒有官方證據欄位時，M5 必須明示無法判定，不能回 0 種（README 第 4 點）。
7. **超過 500 字**：契約沒有 too_long 狀態，目前回 clarify。如果要和 API 的 400 錯誤一致，由 Codex 決定。
8. **詞庫同步**：國家、尺寸、工藝是從 `src/constants/index.ts` 複製的（不能跨目錄改檔），常數有變動時要同步更新 `synonyms.ts`。

## 第三輪

收到整合完成通知後，我會唯讀審查 Codex 的條件保留、SQL 參數、授權、統計、20 筆上限、併發切庫、撤權和失敗處理，結果只寫進 `search-upgrade/claude/review.md`。
