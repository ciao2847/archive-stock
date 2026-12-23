#!/bin/bash
# 安裝／更新／移除每日盲測的本機排程（launchd）。
#   bash scripts/daily-blind/install-schedule.sh [HH:MM]   安裝或更新，預設 09:00
#   bash scripts/daily-blind/install-schedule.sh --remove 移除排程（報告保留）
# 指定時間電腦在睡眠：醒來後補跑一次；當天沒開機：那天跳過，隔天照常只跑一輪。
set -euo pipefail
LABEL=com.archive-stock.daily-blind
APP="$HOME/Library/Application Support/archive-stock-daily-blind"
PLIST="$HOME/Library/LaunchAgents/$LABEL.plist"
LOG="$HOME/Library/Logs/archive-stock-daily-blind.log"

if [ "${1:-}" = "--remove" ]; then
  launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
  rm -f "$PLIST"
  echo "已移除每日盲測排程（報告仍在 $APP/reports）"
  exit 0
fi

TIME="${1:-09:00}"
[[ "$TIME" =~ ^([01][0-9]|2[0-3]):([0-5][0-9])$ ]] || { echo "時間格式要 HH:MM" >&2; exit 2; }
HOUR=$((10#${BASH_REMATCH[1]}))
MINUTE=$((10#${BASH_REMATCH[2]}))
REPO="$(cd "$(dirname "$0")/../.." && pwd)"

mkdir -p "$APP" "$HOME/Library/LaunchAgents" "$HOME/Library/Logs"
cp "$REPO/scripts/daily-blind/local-daily.sh" "$APP/run-daily.sh"
chmod +x "$APP/run-daily.sh"
cat > "$PLIST" <<EOF
<?xml version="1.0" encoding="UTF-8"?>
<!DOCTYPE plist PUBLIC "-//Apple//DTD PLIST 1.0//EN" "http://www.apple.com/DTDs/PropertyList-1.0.dtd">
<plist version="1.0">
<dict>
  <key>Label</key><string>$LABEL</string>
  <key>ProgramArguments</key>
  <array><string>/bin/bash</string><string>$APP/run-daily.sh</string></array>
  <key>EnvironmentVariables</key>
  <dict><key>ARCHIVE_STOCK_REPO</key><string>$REPO</string></dict>
  <key>StartCalendarInterval</key>
  <dict><key>Hour</key><integer>$HOUR</integer><key>Minute</key><integer>$MINUTE</integer></dict>
  <key>StandardOutPath</key><string>$LOG</string>
  <key>StandardErrorPath</key><string>$LOG</string>
</dict>
</plist>
EOF
launchctl bootout "gui/$(id -u)/$LABEL" 2>/dev/null || true
launchctl bootstrap "gui/$(id -u)" "$PLIST"
echo "已排程：每天 $TIME 執行 $APP/run-daily.sh"
echo "報告：$APP/reports/<日期>/summary.md　紀錄：$LOG"
