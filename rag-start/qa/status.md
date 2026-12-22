# QA 進度報告（Antigravity）

- **目前輪次**：純海報上線版（v2.0）案例改寫＋3210 隔離站實測已完成（2026-12-21 22:55）
- **實測目標**：Codex 更新後之隔離站 `http://127.0.0.1:3210/`（純海報搜尋正式站模式 `search_only`、不接 AI；Playwright Chrome，`1280×800` 桌機、`375×800` 手機）
- **整體結果**：**0 P0／0 P1**；15 題純海報案例（`TC-01`–`TC-15`，已完全移除 A17／B17 工程規則，補齊同圖不同工藝、國家、尺寸、預購款、待確認欄位、合併商品、海報欄位更新、跨庫藏、成本與備註不外洩、無結果、純搜尋不接 AI、切庫競態，並雙列「正式站搜尋模式 `search_only`」與「本機 AI 模式 `generated`」預期）於 3210 雙尺寸 **15/15 全數通過**。
- **相容性確認**：Codex 自動化測試 `rag-start/codex/qa.test.mjs` 與 `rag-start/codex/browser.mjs` 均通過；前輪回報之 `/favicon.ico` 404、`body` 外距 16px、`TC-15` 折疊清單三項 P2 已確認修復。
- **寫入範圍確認**：僅新增／更新 `rag-start/qa/` 內檔案與去識別化截圖，未修改任何程式、相依套件、資料庫或共用檔。

---

## 1. QA 產出清單

| 檔案 | 用途 | 狀態 |
| --- | --- | --- |
| [poster-launch-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/poster-launch-report.md) | **純海報上線前 3210 實測完整報告**（15 題實測、雙模式對照、24 張新截圖、前輪 P2 修復複驗、上線前待辦） | **已完成（最新）** |
| [cases.json](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/cases.json) | **v2.0 純海報 15 題驗收案例**（移除全部 A17／B17 規則，分別標註正式站搜尋 `search_only` 與本機 AI `generated` 預期，並回填 3210 實測結果） | **已改寫並更新** |
| [chairman-demo-script.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/chairman-demo-script.md) | **純海報 90 秒展示腳本**（移除全部工程規則，聚焦正式站海報搜尋與選配本機 AI） | **已改寫** |
| [acceptance-spec.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/acceptance-spec.md) | **v2.0 純海報驗收規格書**（對齊雙模式契約、海報資料基準與 15 題矩陣） | **已更新** |
| [round3-generated-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/round3-generated-report.md) | 第三輪本機 Ollama（`qwen2.5:7b`）生成模式補測歷史報告（保留 7B 實測與限制證據） | 歷史留存 |
| [round2-report.md](file:///Users/ciao/Desktop/projects/archive-stock/rag-start/qa/round2-report.md) | 第二輪搜尋原型與對話樣式實測歷史報告 | 歷史留存 |
| `rag-start/qa/screenshots/` | 去識別化實測截圖（新增 24 張純海報版 `poster-TC-*-{desktop-1280,mobile-375}.png`） | **已更新** |

---

## 2. 上線前檢核摘要

- **已驗證通過（3210 隔離站）**：
  - 同圖不同工藝分離（`TC-01`、`TC-02`）、跨國版本不混淆（`TC-03`）、未填欄位維持待確認（`TC-04`）、`A3` 尺寸精準篩選排除 `P03`（`TC-05`）、預購款欄位投影與防偽命中（`TC-06`）。
  - 跨庫藏雙向隔離（`TC-07`、`TC-08`、`TC-09`）、查無海報誠實提示（`TC-10`）、成本／私密備註／原始圖檔零洩漏（`TC-11`）。
  - 海報工藝更新（`P02` 水波紋→燙金＋還原，`TC-12`）、合併商品排除（`P01` 合併至 `P02`＋還原，`TC-13`）。
  - 正式站預設純搜尋不接 AI（`TC-14`）、切庫瞬間清空與 500ms 併發競態防覆寫（`TC-15`）、1280／375 零溢位與鍵盤互動。
- **P2 輕微觀察（不擋上線）**：
  - `Assistant.tsx` 第 182 行來源卡副標顯示 `海報 ·P01`（`·` 後少一格空白），屬純視覺排版細節。
- **正式上線前仍待驗證（與 `codex-progress.md` 一致）**：
  1. 隔離 Supabase 實測正式 Next.js 登入、Dashboard 頂欄「海報搜尋」彈窗、RLS、未登入 `401`、非成員跨庫 `403`、非海報商品排除、實際有填 `preorder_item_name` 之預購款檢索。
  2. 由 Claude 更新 `rag-start/claude/answer.test.mts` 轉為純海報案例並重跑測試。
