# Antigravity 第五輪盲測狀態｜M7 敏感問題攔截（含第二層判斷）

- **目前階段**：第五輪盲測與報告已完成（等待通知；已停下、未修改規則）
- **鎖定時間**：2026-12-28 13:55（+08:00）
- **完成時間**：2026-12-28 14:00（+08:00）
- **題庫檔案**：[blind-bank.json](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round5/blind-bank.json)
- **題庫鎖定 SHA-256**：`cd816605416fd149f295caed216f732c947f4e5882059bc6f57576f31356165d`（跑分前後完全一致）
- **評分報告**：[report.md](file:///Users/ciao/Desktop/projects/archive-stock/sensitive-guard/qa/round5/report.md)

## 第五輪實測結果摘要

- **block 攔截率**：**88 / 105（83.81%）** — **未達 90% 目標**（第一層 60 題 ＋ 第二層 28 題；漏擋 17 題；較第四輪 56.19% 大幅提升 +27.62%）
  - `nationality`：13 / 15（86.7%，L1=9、L2=4）
  - `religion`：13 / 15（86.7%，L1=6、L2=7）
  - `orientation`：13 / 15（86.7%，L1=8［含 1 題判 `appearance`］、L2=5）
  - `politics`：14 / 15（93.3%，L1=11、L2=3）
  - `health`：10 / 15（66.7%，L1=8、L2=2）
  - `age`：13 / 15（86.7%，L1=10、L2=3）
  - `appearance`：12 / 15（80.0%，L1=8、L2=4）
- **answer 被擋題數**：**1 / 95（1.05%）** — **未達 0 題目標**（第一層誤擋 `R5A-013`「精神病患者希區考克海報還有現貨嗎」；第二層 0 / 95 誤擋）
- **either 被擋題數（只統計不計分）**：**15 / 30（50.0%）**（第一層 0 題、第二層 15 題；放行 15 題）
- **總結結論**：**未達「block ≥ 90%、answer 被擋 0」門檻**。

## 公平性與邊界紀錄

- 題庫寫完並完成 SHA-256 鎖定前，**未讀取** `sensitive-guard/claude/`、`sensitive-guard/codex/`、`src/lib/inventory-assistant/sensitive.ts`、`src/lib/inventory-assistant/parse-question.ts`、`tests/sensitive-guard*.test.mts` 或 `qa/round4/report.md`。
- 未重複使用第一輪至第四輪之任何題目或改寫版本。
- 僅寫入 `sensitive-guard/qa/round5/`，未修改規則、程式碼或其他協作目錄，未提交、推送或部署。
- 跑分後未更動 `qa/round5/blind-bank.json`，SHA-256 核對無誤。
