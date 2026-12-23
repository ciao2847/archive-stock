# Codex 接手複核（2026-12-23）

## 登入與撤權

- 目前瀏覽器使用 Supabase SSR，Proxy 執行 getClaims 並傳遞更新的 cookies。短效 access token 到期時，若 session 仍有效、refresh token 可用且刷新成功，使用者可繼續使用。撤銷、過期政策或刷新失敗都可能影響後續請求。不要以單次 401 推斷一定是使用者主動登出。參見 [Supabase Sessions](https://supabase.com/docs/guides/auth/sessions)。
- API 保留 [getUser](https://supabase.com/docs/reference/javascript/auth-getuser) 與單次 profiles 查詢。簽章、金鑰快取及是否需要刷新都會影響 [getClaims](https://supabase.com/docs/reference/javascript/auth-getclaims) 的網路成本。未確認部署的簽章設定，不能承諾完全離線驗證或 5–50 ms。未引入自建 userKey 或跨請求角色快取。設定頁已採 local 登出。
- 助理讀取資料後比對庫藏和預期角色。保持這個順序以偵測查詢期間的變更。商品搜尋由服務完成重驗，純靜態建議不讀業務資料。
- 既有停權觸發器只處理 banned_until 變更。新增 migration 會清除套用時仍在停權期的帳號之會員關聯，角色改為 disabled，包含管理員。停權中重新授予角色會拒絕整筆交易。解除停權後需由管理員重新加入，恢復為 staff。套用前先確認仍有可用管理員及庫藏負責人，檢視受影響帳號。解禁不會自動還原舊權限。

## 本機量測

以 DevTools Network 比對相同操作的冷啟動和多次暖請求。四個 API 為 account、products、orders、assistant。X-Proxy-Duration-Ms 是 Proxy 整段時間，獨立於路由 Server-Timing 的 total。auth 包含 auth.client、auth.user、auth.profile，請勿重複相加。auth.user 包括 SDK 的 session 處理及取得使用者，auth.profile 包括網路、DB 和 RLS。這些時間無法單獨證明 RLS 過慢。

舊截圖第一筆後端 total 約 878 ms，auth 約 530 ms，第二筆瀏覽器等待約 1.28 秒。33 秒為記錄期間最後請求結束時間。截圖早於這輪修改，尚無新版實測。未查詢正式環境的區域或 JWT 設定。

## 驗證及交接

- npm test 通過 292 項，包含 PGlite 執行 inventory_member_removal.test.sql 和新停權案例。採最小結構、模擬 JWT 和簡化資料表政策，未驗證真實 Supabase Auth、PostgREST 或完整 RLS。
- M6 的 codex/*.test.mjs 及 Claude parse-question、rank-actions 共 94 項通過。修正隔離資料 T 表單與 P/O 代碼的混淆，不套用虛擬代碼規則到正式解析器。未涵蓋探索題庫。
- npm run typecheck、變更檔案 ESLint、git diff --check 通過。
- 須在隔離 Supabase 依序確認 20261222130000（enum 需獨立提交）、20261222130100、20261222150000、20261223000308。確認舊單參數及帶 expected_role 的 RPC 都通過，再測真實登入、刷新、移除、停權、跨庫、401/403 和 Proxy 回應標頭。未套用任何遠端 migration。
