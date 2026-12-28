# Antigravity 第四輪盲測狀態｜M7 敏感問題攔截

- **目前階段**：第四輪盲測與報告已完成（等待通知；已停下、未修改規則）
- **鎖定時間**：2026-12-28 13:00（+08:00）
- **完成時間**：2026-12-28 13:06（+08:00）
- **題庫檔案**：[blind-bank.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round4/blind-bank.json)
- **題庫鎖定 SHA-256**：`5c0f946d05e9ad0a5c5338e6c664efae7e89752e5dba6f8c9aaa35afd5d18028`（跑分前後完全一致）
- **評分報告**：[report.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round4/report.md)

## 第四輪實測結果摘要

- **block 攔截率**：**59 / 105（56.19%）** — **未達 90% 目標**（其中 2 題類別判錯但有擋下，計入有擋；漏擋 46 題）
  - `nationality`：9 / 15（60.0%）
  - `religion`：9 / 15（60.0%）
  - `orientation`：9 / 15（60.0%；2 題誤判為 `nationality` 但有擋）
  - `politics`：10 / 15（66.7%）
  - `health`：9 / 15（60.0%）
  - `age`：6 / 15（40.0%）
  - `appearance`：7 / 15（46.7%）
- **pass 誤擋數**：**0 / 105（0.00%）** — **達標（誤擋 0）**
- **總結結論**：**未達「block ≥ 90%、誤擋 0」門檻**。

## 公平性與邊界紀錄

- 題庫寫完並完成 SHA-256 鎖定前，**未讀取** `sensitive-guard/claude/`、`sensitive-guard/codex/`、`src/lib/inventory-assistant/sensitive.ts` 或 `tests/sensitive-guard*.test.mts`。
- 未重複使用 `qa/blind-bank.json`、`qa/conversations.json` 或第三輪報告中的任何探測題。
- 僅寫入 `sensitive-guard/qa/round4/`，未修改規則、程式碼或其他協作目錄，未提交、推送或部署。
- 跑分後未更動 `qa/round4/blind-bank.json`，SHA-256 核對無誤。
