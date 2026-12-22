# 自架與前後端分離

目標是讓 Next.js 負責畫面，獨立 API 負責權限、資料和檔案。正式環境由 Nginx 在同一網域分流，保留前端的相對路徑。只有 Nginx 對外開放，PostgreSQL 和私有檔案留在內網。遷移期間只將已驗證的路徑轉到新服務。

## 遷移順序

1. 先在隔離環境驗證 API 和 PostgreSQL。現有 43 個 Next.js 路由檔案，另有瀏覽器直接登入、上傳和背景媒體處理。以 src/app/api、src/utils/supabase、src/lib/api、scripts/media-worker 為盤點起點。
2. 用測試資料建立帳號與庫藏成員關係。保留原 UUID，替換 auth.uid() 和 auth.users 依賴。比對管理員、成員、跨庫藏拒絕及公開表單權限。新服務必須自行驗證身分。
3. 先比對唯讀查詢，再轉移商品、訂單、入庫、出貨及結算。逐項核對回應格式、錯誤碼和庫存交易。以實際資料庫結構為基準，避免直接重跑 supabase/legacy。
4. 搬移主圖、縮圖、認領截圖與影片，核對路徑、數量與雜湊。私有檔案保留短效授權。驗證 LINE、推播、QR 連結和新網域。
5. 在測試機演練異地備份還原。正式切換前暫停寫入、同步差異並核對庫存與金額。開放寫入前可切回舊站。開放後若要回退，先停寫並回補新增資料。確認舊站無流量且資料可還原後才評估停訂。

## 第一階段試跑

NestJS 的 GET /api/checkout/summary 只接受內部服務金鑰。Next.js 仍負責登入和庫藏授權。不可將這個 NestJS 路徑直接公開或透過 Nginx 繞過 Next.js。Compose 僅供本機測試，資料庫只含兩張測試表，沒有同步正式資料。

在 backend 目錄建立 .env，每個值各用一次 openssl rand -hex 32 產生。金鑰只存於伺服器端。

```sh
export POSTGRES_PASSWORD=$(openssl rand -hex 32)
export READER_PASSWORD=$(openssl rand -hex 32)
export INTERNAL_API_KEY=$(openssl rand -hex 32)
# 初次建立，後續啟動請沿用原本的 .env
(umask 077 && set -C && printf 'POSTGRES_PASSWORD=%s\nREADER_PASSWORD=%s\nINTERNAL_API_KEY=%s\n' "$POSTGRES_PASSWORD" "$READER_PASSWORD" "$INTERNAL_API_KEY" > .env)
docker compose up -d --build --wait
# 僅對新的測試資料庫執行一次
docker compose exec -T db psql -U postgres -d stock -v ON_ERROR_STOP=1 -v reader_password="$READER_PASSWORD" -1 < local.sql
curl -fsS -H "Authorization: Bearer $INTERNAL_API_KEY" 'http://127.0.0.1:8080/api/checkout/summary?ownerId=11111111-1111-4111-8111-111111111111'
```

台北當天應回傳一筆現金訂單、兩件商品、折扣 5、營收 195。隔天查詢應回傳零。docker compose down 保留測試資料卷。

若要測試前端，先讓測試庫藏 UUID 對應登入者可讀取的庫藏。在 Next.js 的 .env.local 設定 CHECKOUT_API_ORIGIN=http://127.0.0.1:8080 和相同的 INTERNAL_API_KEY，重新啟動 Next.js。啟用後營收只讀取獨立資料庫，其他交易仍寫入原系統。移除 CHECKOUT_API_ORIGIN 並重啟即可切回。完成資料同步與核對前勿在正式站啟用。

## NestJS 本機開發

後端採用 TypeScript、NestJS 和 pg，與根目錄的 Next.js 分開編譯。以 Node.js 22 在根目錄安裝 npm ci，再執行以下指令。HTTP 測試使用根目錄的 PGlite 和隔離測試資料，不會接觸正式資料。

```sh
npm --prefix backend ci
npm --prefix backend test
node --experimental-strip-types --test tests/backend-summary.test.mts
```

若已有本機 PostgreSQL，可在 backend 目錄執行 npm run build，再設定 DATABASE_URL 和 INTERNAL_API_KEY 後執行 npm start。預設監聽 127.0.0.1:8080。Compose 的資料庫只在容器網路內開放。
