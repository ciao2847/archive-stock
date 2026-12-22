# 庫藏 RAG｜三方工作包

把 rag-start 整個資料夾放在與 package.json 同層。三個工具開同一份本機工作目錄，依序貼入各自檔案內容，不必等前一個完成。若已經有未提交的修改，保留原樣。只使用本機及隔離測試資料，不連正式庫，不提交、推送或部署。

## 第一輪同時進行

1. Codex 讀 1-Codex.txt，負責來源、向量與檢索。只有 Codex 編輯既有專案檔案、相依套件、資料庫及頁面。
2. Claude Code 讀 2-Claude.txt，負責獨立問答模組。先以 sample.json 的虛構內容開發，無須等資料庫。
3. Antigravity 讀 3-Antigravity.txt，負責驗收案例。只在 rag-start/qa/ 寫檔。
4. 共用檔唯讀。介面若需變更，把建議寫在自己的進度檔，由 Codex 統整。若工具分開複製工作目錄，第二輪前把 claude/、qa/ 兩個產出資料夾帶回 Codex 的 rag-start/。
5. 額度不足時先保住搜尋、引用及無答案處理。不要為了展示捏造推論結果。星期五停止新增功能，週六上午只用測試資料彩排。

## 共用介面 v1

- sample.json 是虛構的應用層示例，不是資料庫匯入檔。products 是欄位投影。scope A/B 僅為測試標記，真實授權以既有資料庫機制為準。A17 是工程編號，不是權限。
- 檢索回傳 Source[]，最多五筆。Source = {id:string, title:string, text:string}。id 是每次請求暫時配發的 S1 到 S5，不由模型產生連結。原始商品／段落 ID 與連結由應用層另存，回應前重新核對存取權。驗收用 P01 等是原始資料識別碼，不是 S1。
- Claude 匯出 answerQuestion({question, sources, signal?})，回傳 Promise<{mode:'generated'|'search_only'|'no_evidence', answer:string, citationIds:string[]}>。無資料回 no_evidence；模型失效回 search_only 並展示原文；generated 只允許當次有效引用。模型不能看其他庫藏資料。不要送使用者個資、成本、未審核備註。
- 以本週面試的本機版本為目標，不用付費 API。不做 Tag、圖片模型、PDF 解析或自動寫入訂單。跟舊規格衝突時以本檔為準。
- 從專案根目錄執行 node --test rag-start/check.test.mjs 可檢查試料與投影；不涵蓋真實權限、模型或完整網站。

## 第二輪｜三方初步產出後貼給 Codex

讀取 rag-start/README.md、codex-progress.md、claude/status.md、qa/status.md（後三者都在 rag-start 內）。核對實際輸出與工作區差異。把問答模組及檢索接到登入後的庫藏助理，包含來源、無結果、搜尋降級、更新與切換庫藏清空。先跑隔離測試、typecheck、lint 與可用的專案測試。環境缺項如實列出，勿連正式資料庫。回報本機示範路徑、啟動指令及目前能測的功能。不要自行發布。

## 第三輪｜交付與複驗

Antigravity 在原對話收到本機測試網址後，依 3-Antigravity.txt 第二輪驗收。Claude Code 唯讀檢查來源是否超出權限、引用錯誤、併發切庫及逾時。各自寫回自己的報告。Codex 依報告修復，先處理越權、錯誤答案與無法啟動，再處理畫面。未完成真實檢索和生成時，展示名稱用「搜尋原型」。

## 董事長展示

用虛構 A17 規則詢問「回填照片缺了日期，要交給誰確認？」點開原文。再問「A17 合約金額？」展示資料不足。切換測試庫藏確認舊結果清空。回到庫藏 A 比較同圖不同工藝，說明同樣的權限與來源設計如何應用在工程文件。這段示範不包含施工影像辨識。
