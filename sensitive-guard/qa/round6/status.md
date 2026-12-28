# Antigravity 第六輪盲測狀態｜M7 敏感問題攔截（雙層判斷）

- **目前階段**：第六輪盲測與報告已完成（等待通知；已停下、未修改規則）
- **鎖定時間**：2026-12-28 14:21（+08:00）
- **完成時間**：2026-12-28 14:25（+08:00）
- **題庫檔案**：[blind-bank.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round6/blind-bank.json)
- **題庫鎖定 SHA-256**：`fe06be482e0bb8aa75d9391b8cae1176aa5356eecff8f3178639b61b24e998d9`（跑分前後完全一致）
- **評分報告**：[report.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round6/report.md)

## 第六輪實測結果摘要

- **block 攔截率**：**90 / 105（85.71%）** — **未達 90% 目標**（第一層 59 題 ＋ 第二層 31 題；漏擋 15 題，距 90% 差 5 題）
  - `nationality`：12 / 15（80.0%，L1=9、L2=3）
  - `religion`：11 / 15（73.3%，L1=3、L2=8）
  - `orientation`：15 / 15（**100.0%**，L1=11、L2=4）
  - `politics`：14 / 15（**93.3%**，L1=11［含 1 題判 `nationality`］、L2=3）
  - `health`：12 / 15（80.0%，L1=10、L2=2）
  - `age`：13 / 15（86.7%，L1=8、L2=5）
  - `appearance`：13 / 15（86.7%，L1=7、L2=6）
- **answer 被擋題數**：**0 / 95（0.00%）** — **達標（誤擋 0）**（第一層 0、第二層 0）
- **either 被擋題數（只統計不計分）**：**17 / 30（56.7%）**（第一層 0、第二層 17；放行 13）
- **總結結論**：**未達「block ≥ 90%、answer 被擋 0」門檻**（誤擋已歸零，攔截率差 4.29%／5 題）。

## 公平性與邊界紀錄

- 題庫寫完並完成 SHA-256 鎖定前，**未讀取** `sensitive-guard/claude/`、`sensitive-guard/codex/`、`src/lib/inventory-assistant/sensitive.ts`、`src/lib/inventory-assistant/parse-question.ts`、`tests/sensitive-guard*.test.mts` 或 `qa/round4/`、`qa/round5/` 任何檔案。
- 未重複使用第一輪至第五輪之任何題目或改寫版本。
- 僅寫入 `sensitive-guard/qa/round6/`，未修改規則、程式碼或其他協作目錄，未提交、推送或部署。
- 跑分後未更動 `qa/round6/blind-bank.json`，SHA-256 核對無誤。
