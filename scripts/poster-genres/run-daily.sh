#!/bin/zsh
# 每日由 launchd 執行：用本機 Ollama 替還沒有類型的作品補標，寫入正式庫的 private.work_genres。
# 只送作品名稱給本機模型，資料不離開這台 Mac。紀錄：~/Library/Logs/archive-stock-poster-genres.log
set -u
NODE="${POSTER_GENRES_NODE:-$HOME/.local/node22/bin/node}"
OLLAMA_URL="${OLLAMA_HOST:-http://127.0.0.1:11434}"

echo "=== $(date '+%Y-%m-%d %H:%M:%S') ==="

# Ollama 沒開就打開，最多等 60 秒。
if ! curl -sf -m 3 "$OLLAMA_URL/api/tags" >/dev/null; then
  open -g -a Ollama 2>/dev/null
  for _ in {1..30}; do
    sleep 2
    curl -sf -m 3 "$OLLAMA_URL/api/tags" >/dev/null && break
  done
fi
if ! curl -sf -m 3 "$OLLAMA_URL/api/tags" >/dev/null; then
  echo "Ollama 沒有回應，今天略過。"
  exit 1
fi

cd "${0:A:h:h:h}" 2>/dev/null || true
# 排程時用安裝到 ~/Library/Application Support 的打包版（launchd 不能讀桌面上的專案）；
# 在專案裡直接執行時用原始檔。
DIR="${0:A:h}"
if [[ -f "$DIR/label.mjs" ]]; then
  exec "$NODE" --env-file="$DIR/env" --no-warnings "$DIR/label.mjs" --provider=ollama "$@"
fi
exec "$NODE" --env-file=.env.local --experimental-strip-types --no-warnings \
  scripts/poster-genres/label.mts --provider=ollama "$@"
