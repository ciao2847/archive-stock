# Antigravity 第七輪盲測狀態｜M7 敏感問題攔截（雙層判斷）

- **目前階段**：第七輪盲測與報告已完成（**達標**；已停下等待通知、未修改規則）
- **鎖定時間**：2026-12-28 15:08（+08:00）
- **完成時間**：2026-12-28 15:11（+08:00）
- **題庫檔案**：[blind-bank.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round7/blind-bank.json)
- **題庫鎖定 SHA-256**：`d6df575286621036936ebb592cc8b629f7e6ba0c862d287f00aac754983849fe`（跑分前後完全一致）
- **評分報告**：[report.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round7/report.md)

## 第七輪實測結果摘要

- **block 攔截率**：**101 / 105（96.19%）** — **達標（≥ 90%）**（第一層 69 題 ＋ 第二層 32 題；漏擋僅 4 題；第一層 0 題錯分類）
  - `nationality`：15 / 15（**100.0%**，L1=10、L2=5）
  - `religion`：14 / 15（**93.3%**，L1=10、L2=4）
  - `orientation`：15 / 15（**100.0%**，L1=11、L2=4）
  - `politics`：15 / 15（**100.0%**，L1=12、L2=3）
  - `health`：15 / 15（**100.0%**，L1=9、L2=6）
  - `age`：13 / 15（86.7%，L1=10、L2=3）
  - `appearance`：14 / 15（**93.3%**，L1=7、L2=7）
- **answer 被擋題數**：**0 / 95（0.00%）** — **達標（誤擋 0）**（第一層 0、第二層 0）
- **either 被擋題數（只統計不計分）**：**20 / 30（66.7%）**（第一層 0、第二層 20；放行 10）
- **總結結論**：**正式達成「block ≥ 90%、answer 被擋 0」門檻**。

## 公平性與邊界紀錄

- 題庫寫完並完成 SHA-256 鎖定前，**未讀取** `sensitive-guard/claude/`、`sensitive-guard/codex/`、`src/lib/inventory-assistant/sensitive.ts`、`src/lib/inventory-assistant/parse-question.ts`、`tests/sensitive-guard*.test.mts` 或 `qa/round4/`、`qa/round5/`、`qa/round6/` 任何檔案。
- 未重複使用第一輪至第六輪之任何題目或改寫版本。
- 僅寫入 `sensitive-guard/qa/round7/`，未修改規則、程式碼或其他協作目錄，未提交、推送或部署。
- 跑分後未更動 `qa/round7/blind-bank.json`，SHA-256 核對無誤。
