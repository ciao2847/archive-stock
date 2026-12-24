#!/bin/bash
# 每日盲測（本機排程版）：拉最新 main → 出題 → 跑題庫 → 有失敗就用 Claude Code（訂閱登入）在 auto-fix/ 分支修題
# → 守門與全套 CI 通過才推分支、開 PR。沒失敗只留報告。一天最多跑一輪；沒開機的日子不補。
# 由 install-schedule.sh 複製到 ~/Library/Application Support/archive-stock-daily-blind/ 再交給 launchd 執行。
# 環境變數（皆可省略）：
#   ARCHIVE_STOCK_REPO  專案位置（預設 ~/Desktop/projects/archive-stock）
#   BASE_REF            出題與 PR 的基底分支（預設 main）
#   FORCE=1             今天已跑過也再跑一次（手動用）
#   CLAUDE_BIN          Claude Code 執行檔（預設找 PATH，再找 VS Code 擴充套件內附的）
set -uo pipefail
export PATH="$HOME/.local/node22/bin:$HOME/.local/bin:/usr/local/bin:/usr/bin:/bin:/usr/sbin:/sbin"

SRC="${ARCHIVE_STOCK_REPO:-$HOME/Desktop/projects/archive-stock}"
BASE_REF="${BASE_REF:-main}"
APP="$HOME/Library/Application Support/archive-stock-daily-blind"
WT="$APP/worktree"
TODAY=$(TZ=Asia/Taipei date +%F)
REPORT="$APP/reports/$TODAY"
WORK="$REPORT/work"
NODE="node --experimental-strip-types --no-warnings"
mkdir -p "$APP/reports"

log() { echo "[$(date '+%F %T')] $*"; }
notify() { osascript -e "display notification \"$1\" with title \"每日盲測\"" >/dev/null 2>&1 || true; }
# 第三個參數 quiet：全過的日子不通知，只留報告。開了 PR、修題沒過或流程出錯才通知。
finish() { echo "$TODAY" > "$APP/last-run"; [ "${3:-}" = quiet ] || notify "$1"; log "$1"; rmdir "$APP/lock" 2>/dev/null; exit "${2:-0}"; }
die() { mkdir -p "$REPORT"; echo "## 每日盲測 $TODAY 沒跑完"$'\n\n'"$1" > "$REPORT/summary.md"; finish "沒跑完：$1" 1; }

if ! mkdir "$APP/lock" 2>/dev/null; then log "另一輪還在跑，跳過"; exit 0; fi
trap 'rmdir "$APP/lock" 2>/dev/null' EXIT
if [ -z "${FORCE:-}" ] && [ "$(cat "$APP/last-run" 2>/dev/null)" = "$TODAY" ]; then log "今天（$TODAY）已跑過，跳過"; exit 0; fi
rm -rf "$REPORT" && mkdir -p "$WORK"
log "開始 $TODAY（基底 $BASE_REF）"

# 1. 拉最新基底到專用 worktree（不動你平常的工作目錄）
git -C "$SRC" fetch -q origin "$BASE_REF" || die "git fetch 失敗（沒網路？）"
if [ ! -d "$WT/.git" ] && [ ! -f "$WT/.git" ]; then
  git -C "$SRC" worktree prune
  git -C "$SRC" worktree add -q --detach "$WT" "origin/$BASE_REF" || die "建立 worktree 失敗"
fi
git -C "$WT" checkout -q -f --detach "origin/$BASE_REF" && git -C "$WT" clean -q -fdx -e node_modules || die "切到最新 $BASE_REF 失敗"
[ -f "$WT/scripts/daily-blind/fix.sh" ] || die "$BASE_REF 還沒有 scripts/daily-blind，請先合併每日盲測的設定 PR"
lock_hash=$(shasum -a 256 "$WT/package-lock.json" | cut -d' ' -f1)
if [ "$(cat "$APP/npm-lock-hash" 2>/dev/null)" != "$lock_hash" ] || [ ! -d "$WT/node_modules" ]; then
  log "安裝套件（package-lock 有變）"
  (cd "$WT" && npm ci --no-audit --no-fund > "$WORK/npm-ci.log" 2>&1) || die "npm ci 失敗"
  echo "$lock_hash" > "$APP/npm-lock-hash"
fi

# 2. 出題（模板口語變體；與修題分開，修題者拿不到出題程式的狀態）
Q="$REPORT/questions.json"
(cd "$WT" && $NODE scripts/daily-blind/generate.mts --date="$TODAY" --out="$Q") || die "出題失敗"
SHA256=$(shasum -a 256 "$Q" | cut -d' ' -f1)
chmod a-w "$Q"

# 3. 跑題
R="$REPORT/results.json"
(cd "$WT" && $NODE inventory-assistant/claude/realistic-run.mts --bank="$Q" --fail --json="$R" > "$REPORT/evaluate.log") || die "跑題失敗"
[ -s "$R" ] || die "跑題沒有產生結果檔（看 evaluate.log）"
total=$(node -e 'console.log(require(process.argv[1]).total)' "$R")
pass=$(node -e 'console.log(require(process.argv[1]).pass)' "$R")
[[ "$total" =~ ^[0-9]+$ && "$pass" =~ ^[0-9]+$ && "$total" -ge 20 ]] || die "跑題結果不完整（total=$total pass=$pass）"
failed=$((total - pass))
if [ "$failed" -eq 0 ]; then
  (cd "$WT" && $NODE scripts/daily-blind/summary.mts --questions="$Q" --initial="$R") > "$REPORT/summary.md"
  finish "$total 題全過，不用修（報告在 reports/$TODAY）" 0 quiet
fi

# 4. 修題（Claude Code 訂閱登入，不用 API 金鑰）
CLAUDE="${CLAUDE_BIN:-$(command -v claude || ls -t "$HOME"/.vscode/extensions/anthropic.claude-code-*/resources/native-binary/claude 2>/dev/null | head -1)}"
[ -x "$CLAUDE" ] || die "找不到 Claude Code 執行檔（可設 CLAUDE_BIN）"
BRANCH="auto-fix/daily-$TODAY"
n=1
while git -C "$SRC" ls-remote --exit-code --heads origin "$BRANCH" >/dev/null 2>&1 || git -C "$WT" show-ref -q "refs/heads/$BRANCH"; do
  n=$((n + 1)); BRANCH="auto-fix/daily-$TODAY-$n"
done
git -C "$WT" switch -q -c "$BRANCH" || die "建立分支失敗"
log "$total 題過 $pass 題，開始修題（$BRANCH）"
REPO="$WT" WORK="$WORK" QUESTIONS="$Q" RESULTS="$R" SHA256="$SHA256" CLAUDE_CMD="$CLAUDE" \
  bash "$WT/scripts/daily-blind/fix.sh" > "$REPORT/fix.log" 2>&1
fixed=$?
cp "$WORK/summary.md" "$REPORT/summary.md" 2>/dev/null
if [ $fixed -ne 0 ]; then
  # 沒過的嘗試存成 diff 留在報告裡，本機分支不留。
  git -C "$WT" add -A -- src tests && git -C "$WT" diff --cached "origin/$BASE_REF" -- src tests > "$REPORT/attempt.diff"
  git -C "$WT" checkout -q -f --detach "origin/$BASE_REF" && git -C "$WT" branch -q -D "$BRANCH"
  finish "$total 題過 $pass 題；修題沒通過守門或 CI，沒開 PR（報告在 reports/$TODAY）" 1
fi

# 5. 提交、推分支、開 PR（只推 auto-fix/，不合併）
case "$BRANCH" in auto-fix/*) ;; *) die "分支名稱不是 auto-fix/：$BRANCH" ;; esac
git -C "$WT" add -- src/lib/inventory-assistant tests \
  inventory-assistant/qa/realistic-daily-bank.json inventory-assistant/claude/realistic-baseline.daily.json
if git -C "$WT" status --porcelain --untracked-files=all | grep -v '^[AM] ' | grep -q .; then die "有預期外的變更，沒有提交"; fi
git -C "$WT" commit -q -F - <<EOF || die "commit 失敗"
fix(assistant): 每日盲測 $TODAY 修 $failed 題，失敗題併入每日題庫

Co-Authored-By: Claude Opus 5.5 <noreply@anthropic.com>
EOF
git -C "$WT" push -q origin "HEAD:refs/heads/$BRANCH" || die "推送分支失敗"
{ cat "$REPORT/summary.md"; printf '\n\n🤖 Generated with [Claude Code](https://claude.com/claude-code)\n'; } > "$WORK/pr-body.md"
# gh 的權杖從 git 已存在鑰匙圈的 GitHub 憑證取用，只給這一個指令，不另存。
GH_TOKEN=$(printf 'protocol=https\nhost=github.com\n\n' | GIT_TERMINAL_PROMPT=0 git credential fill 2>/dev/null | sed -n 's/^password=//p')
url=$(cd "$WT" && GH_TOKEN="$GH_TOKEN" gh pr create --base "$BASE_REF" --head "$BRANCH" \
  --title "每日盲測 $TODAY：修 $failed 題" --body-file "$WORK/pr-body.md" 2>>"$REPORT/fix.log") || die "分支已推送（$BRANCH），但開 PR 失敗"
printf '\nPR：%s\n' "$url" >> "$REPORT/summary.md"
# 分支已在遠端（PR 合併後 GitHub 會自動刪除），本機這份不留。
git -C "$WT" checkout -q -f --detach "origin/$BASE_REF" && git -C "$WT" branch -q -D "$BRANCH"
finish "$total 題過 $pass 題，已修好，PR 待你合併：$url"
