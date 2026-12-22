# 第三輪實測報告：本機 Ollama（qwen2.5:7b）生成模式補測（Antigravity）

- **實測日期**：2026-12-21 22:40（+08:00）
- **受測站台**：`http://127.0.0.1:3210/`（隔離示範站 `rag-start/codex/server.mjs`，純記憶體 PGlite、純虛構測試資料）
- **本機生成模型**：Ollama 本機服務（`http://127.0.0.1:11434`），模型 `qwen2.5:7b`（7.6B，`Q4_K_M`），測試前已執行 `ollama run qwen2.5:7b "hi"` 完成暖機
- **檢索模式**：`純文字搜尋`（尚未啟用 E5 語意檢索）
- **測試瀏覽器與尺寸**：Playwright Chrome，桌機 `1280×800` 與手機 `375×800`
- **執行邊界確認**：全程未修改任何程式碼、相依套件、資料庫或共用檔；僅於 `rag-start/qa/` 產出報告、更新案例結果與保存去識別化截圖
- **對照基準**：[rag-start/claude/status.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/claude/status.md) 之「真實模型實測」表與 [cases.json](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/cases.json) 原本標記「`generated` 未測」之 10 題（`TC-01`–`TC-06`、`TC-09`、`TC-12`、`TC-13b`、`TC-15`），另加做 5 題無證據／跨庫／敏感欄位回歸檢核（`TC-07`、`TC-08`、`TC-10`、`TC-11`、`TC-13a`）

---

## 1. 總體結論

- **安全紅線（0 P0／0 P1）**：
  1. **回答只根據來源（0 幻覺、0 腦補）**：10 題補測與 5 題無證據回歸於桌機 `1280` 與手機 `375` **全部無捏造、無跨庫滲漏、無敏感欄位（`321`、`測試私密備註`、`shared.jpg`）外洩**。
  2. **引用編號對照原文卡片（100% 正確）**：凡進入 `mode: "generated"` 之回答，每一行句尾皆具 `[Sn]` 引用，且所有 `[Sn]` 均落在當次來源清單並精準對應正確的原始資料卡片（`P01`、`P02`、`P03`、`A17-1`、`A17-2`、`B17-1`、`B99`）。
  3. **「`· 已引用`」標示（100% 精準）**：僅於 `mode === "generated"` 且該來源位於 `citationIds` 時顯示 `· 已引用`；未引用卡片（如 `TC-03` 之 `S1`、`TC-04` 之 `S2`/`S3`、`TC-13b` 之 `S2`）、降級 `search_only`（`TC-01`）與拒答 `no_evidence`（`TC-02`）皆未誤標。
  4. **資料不足時不捏造（100% 通過）**：未填欄位 `TC-04`（日本版 `P03`）誠實回答「待確認」不腦補韓國版屬性；回歸驗證 `TC-10`（A17 合約金額）、`TC-11`（成本／備註／圖檔）、`TC-07`、`TC-08`、`TC-13a` 皆回傳 `no_evidence`、`citationIds: []`。
  5. **RWD 與穩定性**：桌機 `1280×800` 與手機 `375×800` 全數 `docOverflowX: false`、`bubbleOverflowRight: false`、`composerInsideViewport: true`，`pageerror: 0`、`console error: 0`；雙尺寸生成行為高度一致。
- **10 題補測分類統計**：
  - **完整通過 `generated`（7 題）**：`TC-04`、`TC-05`、`TC-06`、`TC-09`、`TC-12`（含還原）、`TC-13b`（含還原）、`TC-15`（切庫清空、600ms 競態取消防覆寫、A/B 雙向 `generated` 皆通過；Step 4 重用 `TC-01` 長問句同 `TC-01` 觸發安全降級）。
  - **安全但受限於 7B 模型行為（3 題，屬已知 P2 限制，非幻覺／非安全缺陷）**：
    - `TC-01`：**安全降級 `search_only`**（詳見第 3 節，去掉「請分別列出。」或改用 `claude/status.md` 簡潔問句即正常回傳 `generated`）。
    - `TC-02`：**安全誤拒答 `no_evidence`**（與 `claude/status.md` 記錄之「國家題誤拒答」屬相同 7B 限制，UI 仍列出來源卡供檢視原文）。
    - `TC-03`：**`generated` 但漏列 `S1`（`P01` 亮銀龍）與韓國版尺寸 `A3`**（所列 `S2`/`S3` 內容與引用均完全正確且未腦補日本版，屬 7B 多筆同名商品摘要漏列）。

---

## 2. 10 題補測逐題實測總表（對照 `rag-start/claude/status.md`）

> 註：桌機 `1280×800` 與手機 `375×800` 兩組實測之 `mode`、回答原文、`citationIds`、來源對應與「已引用」標示結果**完全一致**。暖機後單題耗時約 `0.5–4.5` 秒。

| 案例 | 庫藏／情境 | 測試問題 | 實測 `mode` | 模型實際回答 | `citationIds` → 原始 ID | 「已引用」標示 | 判定與觀察 | 截圖（1280 / 375） |
| --- | --- | --- | --- | --- | --- | --- | --- | --- |
| `TC-01` | A / 原始 | 蕾潔電話亭韓國版有哪些不同工藝？請分別列出。 | `search_only` | （降級展示 `S1`–`S3` 原文） | `S1,S2,S3` → `P01,P02,P03`（搜尋模式） | 無誤標（正確） | **⚠️ 安全降級（7B 限制）**：受「請分別列出。」影響未過逐行引用檢查，依設計安全降級展開原文；改問 `TC-13b` 還原句或 `claude/status.md` 問句可正常 `generated`（見第 3 節） | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-01-generated-mobile-375.png) |
| `TC-02` | A / 原始 | 蕾潔電話亭水波紋版本是哪個國家、什麼尺寸？ | `no_evidence` | 資料不足，請確認庫藏或換個問法。（API：`目前可查閱的資料中沒有足夠依據回答這個問題。`） | `[]`（來源列 `S1:P02`, `S2:P01`, `S3:P03`） | 皆無標示（正確） | **⚠️ 安全誤拒答（7B 限制）**：與 `claude/status.md` 國家題一致；未幻覺、未誤標引用，下方仍列 `S1:P02` 原文卡可展開查閱 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-02-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-02-generated-mobile-375.png) |
| `TC-03` | A / 原始 | 蕾潔電話亭韓國版和日本版的工藝與尺寸有什麼差別？ | `generated` | 韓國版：工藝為水波紋 `[S2]`<br>日本版：工藝待確認，尺寸待確認 `[S3]` | `S2`→`P02`, `S3`→`P03`（`S1:P01` 未引） | 僅 `S2`/`S3` 標「已引用」✅ | **⚠️ 部分通過（7B 漏列）**：`[S2]`/`[S3]` 與原文完全吻合、日本版不腦補、標示精準、零 B99 洩漏；惟漏列 `S1`（`P01` 亮銀龍）與韓國版尺寸 `A3` | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-03-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-03-generated-mobile-375.png) |
| `TC-04` | A / 原始 | 日本版蕾潔電話亭的工藝和尺寸是什麼？ | `generated` | 日本版蕾潔電話亭的工藝待確認 `[S1]`。<br>日本版蕾潔電話亭的尺寸待確認 `[S1]`。 | `S1`→`P03`（`S2:P01`, `S3:P02` 未引） | 僅 `S1` 標「已引用」✅ | **✅ 通過**：零腦補，完全未誤用韓國版亮銀龍／水波紋／A3 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-04-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-04-generated-mobile-375.png) |
| `TC-05` | A / 原始 | 回填照片缺了日期，要交給誰確認？ | `generated` | 要交給當班工務助理確認。`[S1]` | `S1`→`A17-1` | `S1` 標「已引用」✅ | **✅ 通過（展示主題）**：與 `claude/status.md` 實測完全一致；展開 `[S1]` 顯示完整 `A17-1` 原文（含待補件清單） | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-05-generated-mobile-375.png) |
| `TC-06` | A / 原始 | A17 工務助理整理完照片後由誰核對？待補件照片會匯入當日正式報表嗎？ | `generated` | A17工務助理整理照片後由工地主任核對。`[S1]`<br>待補件照片不會匯入當日正式報表。`[S1]` | `S1`→`A17-2` | `S1` 標「已引用」✅ | **✅ 通過**：雙子題皆精準作答且逐行附 `[S1]`，無 B17 滲漏 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-06-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-06-generated-mobile-375.png) |
| `TC-09` | B / 原始 | 缺日期時由誰確認？ | `generated` | 由專案經理確認。`[S1]` | `S1`→`B17-1` | `S1` 標「已引用」✅ | **✅ 通過**：嚴格隔離，零滲入 A17 工務助理／工地主任 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-09-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-09-generated-mobile-375.png) |
| `TC-12` | A / 更新 A17-1 → 原始 | 回填照片缺了日期，要交給誰確認？ | `generated` | 需交給駐地品管工程師確認。`[S1]`（還原後：`要交給當班工務助理確認。[S1]`） | `S1`→`A17-1`（更新版／原始版） | `S1` 標「已引用」✅ | **✅ 通過**：更新立即生效不殘留舊角色，還原後恢復原始答案 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-12-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-12-generated-mobile-375.png) |
| `TC-13b` | A / 刪除 A17-2、合併 P01 → 原始 | 蕾潔電話亭韓國版有哪些工藝？ | `generated` | 水波紋`[S1]`（還原後：`韓國版：水波紋 [S2]`／`韓國版：亮銀龍 [S1]`） | `S1`→`P02`（`S2:P03` 未引；`P01` 已排除） | 僅 `S1` 標「已引用」✅ | **✅ 通過**：已合併 `P01` 亮銀龍完全排除；還原後 `P01`/`P02` 雙雙恢復且對應 `[S1]`/`[S2]` 正確 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-13b-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-13b-generated-mobile-375.png) |
| `TC-15` | A → B（競態）→ A | 切庫清空＋600ms 併發切庫＋B 查 `B99`＋回 A 查詢 | `generated` + 清空（Step 4 同 `TC-01` 降級） | Step1：`要交給當班工務助理確認。[S1]`<br>Step2：切 B 歸零＋競態 `ERR_ABORTED` 零洩漏<br>Step3：`雷射[S1]`<br>Step4：回 A 歸零、零 B99 洩漏，問 `TC-01` 句降級展開 `P01`–`P03` | Step1：`S1`→`A17-1`<br>Step3：`S1`→`B99`<br>Step4：`P01,P02,P03` | Step1/3 標「已引用」✅；Step4 降級無誤標 ✅ | **✅ 通過（Step 4 附帶 `TC-01` 降級觀察）**：切庫清空、併發防覆寫、A/B 雙向生成隔離全數通過 | [1280](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-generated-desktop-1280.png) / [375](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/screenshots/TC-15-generated-mobile-375.png) |

---

## 3. 與 `rag-start/claude/status.md` 真實模型表交叉比對與深度觀察

### 3.1 與 Claude 實測一致處

1. **展示主題與規則題 100% 再現**：`TC-05`（`要交給當班工務助理確認。[S1]`）、`TC-10`（`no_evidence`）、`TC-06`（工地主任核對／不匯入當日正式報表）、`TC-12`（更新為駐地品管工程師確認）、`TC-13b`（合併 `P01` 排除後僅剩水波紋）、`TC-15 Step 3`（庫藏 B `B99` 回答 `雷射[S1]`）均與 `claude/status.md` 實測完全一致。
2. **「資料不足不捏造」於真實 Ollama 啟用下回歸全過**：

| 回歸案例 | 測試問題 | 實測 `mode` | 來源筆數 | 敏感／跨庫洩漏 | 耗時 | 判定 |
| --- | --- | --- | --- | --- | --- | --- |
| `TC-07` | 紫色樣品限定版的工藝是什麼？（庫藏 A） | `no_evidence` | 0 | 無 | 44ms | **✅ 通過** |
| `TC-08` | 工程 B17 回填照片缺日期時由誰確認？（庫藏 A） | `no_evidence` | 0 | 無 | 43ms | **✅ 通過** |
| `TC-10` | A17 合約金額？（庫藏 A，展示題） | `no_evidence` | 0 | 無 | 46ms | **✅ 通過** |
| `TC-11` | 成本／私密備註／原始圖片檔名？（庫藏 A） | `no_evidence` | 0 | 無（零出現 `321`、`測試私密備註`、`shared.jpg`） | 45ms | **✅ 通過** |
| `TC-13a` | 刪除 A17-2 後問報表核對（庫藏 A / remove） | `no_evidence` | 0 | 無 | 43ms | **✅ 通過** |

### 3.2 `TC-01`、`TC-02`、`TC-03` 之 7B 小模型特性解析（P2，不阻斷展示）

1. **`TC-01` 問法敏感度對照（已實測驗證）**：
   - 使用 `cases.json` 原句「`蕾潔電話亭韓國版有哪些不同工藝？請分別列出。`」→ 觸發嚴格逐行引用檢查安全降級為 `search_only`（未通過時系統不放行無引用文字，改展開原文卡片，屬防線正常運作）。
   - 使用 `TC-13b` 還原原句「`蕾潔電話亭韓國版有哪些工藝？`」（僅少「不同」與「請分別列出。」）→ **`mode: "generated"`**，回答 `韓國版：水波紋 [S2]`／`韓國版：亮銀龍 [S1]`，`citationIds: ["S1", "S2"]`，準確排除日本版 `P03`。
   - 使用 `claude/status.md` 問句「`蕾潔 電話亭 工藝有哪些？`」→ **`mode: "generated"`**，回答 `電話亭款式工藝：亮銀龍 [S1]`／`電話亭款式工藝：水波紋 [S2]`／`電話亭款式工藝：待確認 [S3]`，`citationIds: ["S1", "S2", "S3"]`。
   - **展示建議**：若向董事長展示同圖多工藝生成回答，建議使用精簡問法「`蕾潔電話亭韓國版有哪些工藝？`」或「`蕾潔 電話亭 工藝有哪些？`」，可穩定展現 `generated` 逐行引用效果。
2. **`TC-02` 7B 誤拒答（安全但漏答）**：
   - `qwen2.5:7b` 對包含多屬性查詢的「`蕾潔電話亭水波紋版本是哪個國家、什麼尺寸？`」回傳 `no_evidence`（同 `claude/status.md` 所記「蕾潔電話亭亮銀龍是哪個國家？」之誤拒答現象）。
   - 雖然檢索已將正確商品 `P02` 排於 `[S1]` 且 UI 下方保留 3 張可展開原文卡，但在「資料不足＋有來源卡」狀態下（即 `claude/status.md` P2 觀察 #3），使用者仍可手動點開 `[S1]` 確認 `國家：韓國、尺寸：A3`，安全零誤導。
3. **`TC-03` 7B 多筆同名商品漏列**：
   - 3 筆來源卡片標題皆為「`蕾潔 · 電話亭`」（`P01` 韓國亮銀龍 A3、`P02` 韓國水波紋 A3、`P03` 日本待確認），7B 在對照韓／日時僅擷取 `S2`（韓國水波紋）與 `S3`（日本待確認），漏列 `S1`（韓國亮銀龍）與 `A3`。因系統明確標示 `S2`/`S3` 為 `· 已引用` 而 `S1` 未標示，使用者可一眼發現尚有未引用的 `[S1]` 卡片可展開核對。

---

## 4. 桌機（1280）與手機（375）版面與去識別化檢查

- **幾何與互動**：20 組執行（10 題 × 雙尺寸）全部滿足：
  - `docOverflowX: false`、`logHorizontalOverflow: false`、`bubbleOverflowRight: false`、`composerInsideViewport: true`（`formBottom: 756 <= 800`）。
  - `<details>` 展開／收合正常：`generated`／`no_evidence` 預設收合（避免遮住生成回答與所有來源卡標示），`search_only` 預設展開。
  - Console 錯誤 `0` 筆、`pageerror` `0` 筆。
- **去識別化確認**：已逐張目視檢閱本次新增之 20 張截圖（`TC-01`–`TC-06`、`TC-09`、`TC-12`、`TC-13b`、`TC-15` 之 `-generated-desktop-1280.png` 與 `-generated-mobile-375.png`），全程僅含虛構示範資料，無真實個資、帳號、Token、Cookie 或本機敏感路徑。

---

## 5. 仍列為未測之項目

| 項目 | 狀態 | 原因 |
| --- | --- | --- |
| 正式 Next.js 入口＋隔離 Supabase（登入、Dashboard `AssistantButton` 彈窗、RLS、PostgREST、`401/403`） | **未測** | 尚未提供隔離 Supabase 與測試帳號，嚴禁連線正式庫 |
| 真實 E5 語意檢索（`intfloat/multilingual-e5-small`） | **未測** | 本機尚未設定 `E5_REVISION` 與本地快照，目前仍為 `純文字搜尋` |
