#!/bin/zsh
# 啟用或關閉每日補標排程（macOS launchd）。
#   zsh scripts/poster-genres/schedule.sh install   # 每天 10:00 執行；Mac 睡眠時錯過的，醒來後補跑
#   zsh scripts/poster-genres/schedule.sh run       # 立刻跑一次（寫入）
#   zsh scripts/poster-genres/schedule.sh uninstall
set -eu
LABEL="com.archive-stock.poster-genres"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
SRC="${0:A:h}"
PROJECT="${0:A:h:h:h}"
# launchd 不能讀桌面上的專案，所以安裝一份打包版到這裡。改了 rules.json 或程式後重跑 install。
APP="$HOME/Library/Application Support/archive-stock-poster-genres"
SCRIPT="$APP/run-daily.sh"
LOG="$HOME/Library/Logs/archive-stock-poster-genres.log"

case "${1:-}" in
  install)
    mkdir -p "$HOME/Library/LaunchAgents" "$HOME/Library/Logs" "$APP"
    cd "$PROJECT"
    npx esbuild scripts/poster-genres/label.mts --bundle --platform=node --format=esm \
      --log-level=warning --outfile="$APP/label.mjs" \
      --banner:js="import { createRequire } from 'node:module'; const require = createRequire(import.meta.url);"
    cp "$SRC/rules.json" "$SRC/run-daily.sh" "$APP/"
    # 只複製需要的兩個變數，權限只限本人。
    (umask 077; grep -E '^(NEXT_PUBLIC_SUPABASE_URL|SUPABASE_URL|SUPABASE_SECRET_KEY|SUPABASE_SERVICE_ROLE_KEY)=' .env.local > "$APP/env")
    cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/zsh</string><string>$SCRIPT</string><string>--apply</string></array>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>10</integer><key>Minute</key><integer>0</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
    launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
    launchctl bootstrap "gui/$UID" "$PLIST"
    echo "已啟用：每天 10:00 補標。紀錄：$LOG"
    ;;
  run)
    launchctl kickstart "gui/$UID/$LABEL"
    echo "已觸發，結果看：$LOG"
    ;;
  uninstall)
    launchctl bootout "gui/$UID/$LABEL" 2>/dev/null || true
    rm -f "$PLIST"
    rm -rf "$APP"
    echo "已關閉每日補標。"
    ;;
  *)
    echo "用法：zsh scripts/poster-genres/schedule.sh install|run|uninstall"
    exit 1
    ;;
esac
