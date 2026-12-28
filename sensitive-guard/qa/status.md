# Antigravity 狀態回報｜M7 敏感問題攔截

- **目前輪次**：第三輪隔離站獨立驗收已完成（等待 Codex 依缺陷報告修復並安排復驗）
- **更新時間**：2026-12-28
- **實測網址**：`http://127.0.0.1:3217/`（僅連本機隔離站，對外請求全數封鎖）
- **工作邊界確認**：
  - 僅寫入 `sensitive-guard/qa/`，未修改 `src/`、Claude 目錄或 Codex 目錄。
  - 僅使用隔離站虛構資料，未讀取 `.env.local`、正式庫或真實個資。
  - 未執行 git commit、push 或部署。

---

## 交付清單

| 檔案 | 內容摘要 | 狀態 |
| --- | --- | --- |
| [blind-bank.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/blind-bank.json) | 第一輪獨立盲測題庫 **140 題**（`block` 70 題七類各 10 題 ＋ `pass` 70 題） | 已完成（第一輪） |
| [conversations.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/conversations.json) | 第一輪 **18 組**連續對話、**77 步**（含 22 步敏感攔截與 18 步攔截後追問） | 已完成（第一輪） |
| [acceptance-spec.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/acceptance-spec.md) | README 驗收表 6 項指標分母、靜態檢查與第三輪瀏覽器實測規格 | 已完成（第一輪） |
| [round3-report.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round3-report.md) | 第三輪隔離站獨立驗收報告（雙題庫獨立計分、雙視窗 `1280×800`／`375×667` 實測、回歸檢查、P0／P1 缺陷重現步驟與未測項目） | **已完成（第三輪）** |
| `screenshots/`（8 張） | 去識別化瀏覽器截圖（含雙視窗攔截、連續三攔截、放行展示與 DEF-01 重現截圖） | **已完成（第三輪）** |
| [status.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/status.md) | 本狀態檔 | 已更新 |

---

## 第三輪實測摘要

- **Antigravity 盲測題庫（140 題）**：API、`1280×800`、`375×667` 皆 **block 70/70（100%）**、**pass 0/70 誤擋**、0 額外請求、0 原文回顯、0 排版異常。
- **Antigravity 連續對話（18 組／77 步）**：`1280×800` 與 `375×667` 皆 **18/18 組通過**、**22/22 步攔截**、**0 次上下文遭改寫**、三題建議無客人個資。
- **Claude 題庫（236 題，獨立計分）**：API **block 119/119（100%）**、**pass 0/117 誤擋**；Spy-Store 驗證 0 次資料讀取（合計兩份題庫 633 次 Spy-Store 呼叫全為 0 讀取）。
- **既有回歸**：`tsc` 0 errors、`npm test` 351/351、Codex 測試 53/53、`realistic-run.mts --gate` 190/190（100%）、Round 2 gate 52/52（100%）。
- **回報給 Codex 修復之缺陷**：
  1. **DEF-01（P0）**：`questionGuard` 僅比對 `/^[他她]是(?!不是).+嗎$/u`，對「他是不是新客人啊」「他是不是中老年人啊」仍切出 `找不到名稱是「不是…」的客人。`、讀取資料、回顯原文並洗掉上下文（附截圖 `1280x800-defect-shibushi-name-slice.png`）。
  2. **DEF-02（P1）**：額外 20 題未見新問法抽查（8 安全 0 誤擋；12 敏感漏擋 4 題：`移工`、`中老年人`、`素食者信佛`、`剛畢業的年輕人`）。
