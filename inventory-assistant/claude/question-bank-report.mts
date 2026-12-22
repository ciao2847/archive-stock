// 產生 question-bank-report.md：依狀態、來源與 action 統計通過率，列出所有失敗句。
// 用法：node --experimental-strip-types inventory-assistant/claude/question-bank-report.mts
import { writeFileSync } from "node:fs";
import { ROWS, STATUS, judge, type Row, type Verdict } from "./question-bank-judge.mts";

const results = ROWS.map((row) => ({ row, v: judge(row) }));
type R = { row: Row; v: Verdict };
const pct = (a: number, b: number) => (b ? `${Math.round((a / b) * 100)}%` : "—");
const rate = (rs: R[]) => {
  const judged = rs.filter((r) => r.v.verdict !== "todo");
  const pass = judged.filter((r) => r.v.verdict === "pass").length;
  return `${pass}/${judged.length}（${pct(pass, judged.length)}）`;
};
const by = (f: (r: R) => boolean) => results.filter(f);
const LABEL = { ok: "✅", gap: "🟡", new: "⬜" } as const;
const cell = (s: string) => s.replace(/\|/g, "\\|");

const lines: string[] = [];
lines.push("# 題庫測試報告", "", `${new Date().toISOString().slice(0, 10)}，由 question-bank-report.mts 產生。不要手改。`, "");
lines.push("## 總覽", "", "通過率只算 ✅ 和 🟡 以及反例；⬜ 尚未實作的問法是待辦，不列入分母。", "");
lines.push("| | Claude | Antigravity（盲寫） | 合計 |", "|---|---|---|---|");
const groups: [string, (r: R) => boolean][] = [
  ["✅ 問法", (r) => r.row.kind === "phrasing" && STATUS[r.row.expect] === "ok"],
  ["🟡 問法", (r) => r.row.kind === "phrasing" && STATUS[r.row.expect] === "gap"],
  ["追問", (r) => r.row.kind === "followup" && r.v.verdict !== "todo"],
  ["反例", (r) => r.row.kind === "contrast" && r.v.verdict !== "todo"],
];
for (const [name, f] of groups)
  lines.push(
    `| ${name} | ${rate(by((r) => f(r) && r.row.source === "claude"))} | ${rate(by((r) => f(r) && r.row.source === "antigravity"))} | ${rate(by(f))} |`,
  );
const todo = by((r) => r.v.verdict === "todo");
const wrong = todo.filter((r) => r.v.wrongAnswer);
lines.push("", `⬜ 待辦 ${todo.length} 句，其中 **${wrong.length} 句現在會被認成別的問題而答錯**（見最後一節）。`, "");

lines.push("## 各 action", "", "| action | 狀態 | Claude | Antigravity | 最常被認成 |", "|---|---|---|---|---|");
for (const [action, st] of Object.entries(STATUS)) {
  const rs = by((r) => r.row.expect === action && r.row.kind !== "contrast");
  const fails = rs.filter((r) => r.v.verdict !== "pass");
  const top = Object.entries(
    fails.reduce<Record<string, number>>((m, r) => ((m[r.v.got] = (m[r.v.got] ?? 0) + 1), m), {}),
  )
    .sort((a, b) => b[1] - a[1])
    .slice(0, 2)
    .map(([g, n]) => `${g}×${n}`)
    .join("、");
  const show = (src: string) => {
    const s = rs.filter((r) => r.row.source === src);
    if (st === "new") return `待辦 ${s.length}`;
    return rate(s);
  };
  lines.push(`| ${action} | ${LABEL[st]} | ${show("claude")} | ${show("antigravity")} | ${top || ""} |`);
}

const failList = (title: string, rs: R[]) => {
  lines.push("", `## ${title}（${rs.length}）`, "", "| ID | 來源 | 種類 | 問題 | 預期 | 實際 |", "|---|---|---|---|---|---|");
  for (const { row, v } of rs)
    lines.push(`| ${row.id} | ${row.source} | ${row.kind} | ${cell(row.question)} | ${row.expect} | ${v.got} |`);
};
failList("失敗：✅ 和 🟡", by((r) => r.v.verdict === "fail" && r.row.kind !== "contrast"));
failList("失敗：反例", by((r) => r.v.verdict === "fail" && r.row.kind === "contrast"));
failList("⬜ 尚未實作但現在會答錯", wrong);

const out = new URL("./question-bank-report.md", import.meta.url);
writeFileSync(out, lines.join("\n") + "\n");
const judged = results.filter((r) => r.v.verdict !== "todo");
console.log(
  `判定 ${judged.length} 句，通過 ${judged.filter((r) => r.v.verdict === "pass").length}，失敗 ${judged.filter((r) => r.v.verdict === "fail").length}；待辦 ${todo.length}（會答錯 ${wrong.length}）`,
);
