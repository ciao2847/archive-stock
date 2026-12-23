#!/usr/bin/env bash
# 每日盲測：修題 → 守門 → 併題 → 全套 CI → 白話摘要。由 local-daily.sh 呼叫。
# 必要環境變數：
#   REPO       修題用的工作目錄（已切到 auto-fix/ 分支，不能是 main）
#   WORK       放中間產物的暫存目錄（在 REPO 外面）
#   QUESTIONS  今天的題目檔（在 REPO 外面）
#   RESULTS    今天第一次評分的結果
#   SHA256     題目檔雜湊（出題時算的）
#   CLAUDE_CMD Claude Code 執行檔（訂閱登入），預設 claude
# 結束碼 0 = 修好且 CI 全過，可以開 PR；其他 = 不開 PR。摘要一律寫到 $WORK/summary.md。
set -uo pipefail
: "${REPO:?}" "${WORK:?}" "${QUESTIONS:?}" "${RESULTS:?}" "${SHA256:?}"
CLAUDE_CMD="${CLAUDE_CMD:-claude}"
NODE="node --experimental-strip-types --no-warnings"
RUN="inventory-assistant/claude/realistic-run.mts"

branch=$(git -C "$REPO" rev-parse --abbrev-ref HEAD)
case "$branch" in auto-fix/*) ;; *) echo "只能在 auto-fix/ 分支修題，目前是 $branch" >&2; exit 2 ;; esac

mkdir -p "$WORK"
PRISTINE="$WORK/pristine"
rm -rf "$PRISTINE" && cp -R "$REPO/scripts/daily-blind" "$PRISTINE"
BASE=$(git -C "$REPO" rev-parse HEAD)
NOTES="$WORK/notes.md"
DISPUTES="$WORK/disputes.json"
CHECKS="$WORK/checks.md"
: > "$CHECKS"

summary() {
  $NODE "$PRISTINE/summary.mts" --questions="$QUESTIONS" --initial="$RESULTS" --final="$WORK/final.json" \
    --disputes="$DISPUTES" --notes="$NOTES" --checks="$CHECKS" > "$WORK/summary.md"
}
fail() { echo "- ❌ $1" >> "$CHECKS"; summary; echo "$1" >&2; exit 1; }

# 1. 修題（修題者看不到也改不到出題程式的輸出以外的東西；push/commit 不在允許清單）
failures=$($NODE -e '
  const r = JSON.parse(require("fs").readFileSync(process.argv[1], "utf8"));
  console.log(r.results.filter(x => !x.pass).map(x => `- ${x.id}「${x.q}」預期 ${x.expect} → 實際 ${x.got}`).join("\n"));
' "$RESULTS")
prompt=$(cat "$PRISTINE/fixer-prompt.md")
prompt=${prompt//\{\{QUESTIONS\}\}/$QUESTIONS}
prompt=${prompt//\{\{FAILURES\}\}/$failures}
prompt=${prompt//\{\{NOTES\}\}/$NOTES}
prompt=${prompt//\{\{DISPUTES\}\}/$DISPUTES}
echo "▶ 修題者開始"
(cd "$REPO" && $CLAUDE_CMD -p "$prompt" \
  --add-dir "$WORK" \
  --permission-mode acceptEdits \
  --allowedTools "Read,Edit,Write,Glob,Grep,Bash(node:*),Bash(npm test:*),Bash(npx tsc:*),Bash(git diff:*),Bash(git status:*),Bash(git log:*)" \
  --disallowedTools "Bash(git push:*),Bash(git commit:*),Bash(git checkout:*),Bash(git reset:*),Bash(gh:*),WebFetch,WebSearch" \
  --max-turns "${FIXER_MAX_TURNS:-80}" < /dev/null) > "$WORK/fixer.log" 2>&1 || echo "- ⚠️ 修題者非正常結束（看 fixer.log）" >> "$CHECKS"
echo "▶ 修題者結束"

# 2. 守門（修題前的原始版本）：題目檔、白名單、測試只增不刪、爭議題
$NODE "$PRISTINE/guard.mts" --stage=pre --repo="$REPO" --base="$BASE" --questions="$QUESTIONS" \
  --sha256="$SHA256" --results="$RESULTS" --disputes="$DISPUTES" || fail "守門檢查（修題範圍）沒過"
echo "- ✅ 守門：只改了助理解析／回答程式與測試，測試沒有刪改" >> "$CHECKS"

# 3. 失敗題併入題庫（流程做，不是修題者做），寫基準
$NODE "$PRISTINE/merge.mts" --repo="$REPO" --questions="$QUESTIONS" --results="$RESULTS" --disputes="$DISPUTES"
(cd "$REPO" && $NODE "$RUN" --bank=qa/realistic-daily-bank.json --write-baseline > /dev/null)

# 4. 守門：題庫只多了應併入的題、全過、拒答與權限邊界沒放寬
$NODE "$PRISTINE/guard.mts" --stage=post --repo="$REPO" --base="$BASE" --questions="$QUESTIONS" \
  --sha256="$SHA256" --results="$RESULTS" --disputes="$DISPUTES" || fail "守門檢查（題庫與拒答邊界）沒過"
echo "- ✅ 拒答與權限邊界：$(grep -c '^    "' "$PRISTINE/boundary-canaries.json") 句固定題在兩種情境下都仍拒答" >> "$CHECKS"

# 5. 全套 CI（與 .github/workflows/assistant-quality.yml 相同）
check() {
  local name="$1"; shift
  if (cd "$REPO" && "$@" > "$WORK/check.log" 2>&1); then echo "- ✅ $name" >> "$CHECKS"
  else tail -40 "$WORK/check.log" >&2; fail "$name"; fi
}
check "型別檢查" npx tsc --noEmit -p .
check "單元測試（npm test）" npm test
check "Codex 助理測試" bash -c 'node --test inventory-assistant/codex/*.test.mjs'
check "正式題庫門檻" $NODE "$RUN" --gate
check "第二輪盲測題庫門檻" $NODE "$RUN" --bank=qa/realistic-round2-bank.json --gate
check "每日盲測題庫門檻" $NODE "$RUN" --bank=qa/realistic-daily-bank.json --gate

# 6. 今天的題目重跑一次（摘要用）
(cd "$REPO" && $NODE "$RUN" --bank="$QUESTIONS" --json="$WORK/final.json" > /dev/null)
summary
git -C "$REPO" diff --quiet "$BASE" -- src tests && fail "修題者沒有修改任何程式"
echo "✔ 修好且 CI 全過"
