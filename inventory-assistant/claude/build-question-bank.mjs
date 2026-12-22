// 合併 Claude 的 question-bank.md 與 Antigravity 的 qa/blind-phrasings.json，輸出 question-bank.json。
// 用法：node inventory-assistant/claude/build-question-bank.mjs
import { readFileSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { dirname, join } from "node:path";

const here = dirname(fileURLToPath(import.meta.url));
const md = readFileSync(join(here, "question-bank.md"), "utf8");
const blind = JSON.parse(readFileSync(join(here, "../qa/blind-phrasings.json"), "utf8"));

const STATUS = {};
const SUBJECTS = new Set(["customer", "order", "procurement", "character", "work", "product"]);
const ACTION_RE = /\b([a-z]+\.[a-z]+)\b/;
const quoted = (s) => [...s.matchAll(/「([^」]+)」/g)].map((m) => m[1]);
const domainOf = (a) => a.split(".")[0];

/** 反例或追問「→ …」後面的文字 → 預期結果。 */
function target(arrow, self) {
  if (/本題/.test(arrow)) return self;
  const m = arrow.match(ACTION_RE);
  if (m) return m[1];
  if (/商品搜尋/.test(arrow)) return "search";
  if (/拒答/.test(arrow)) return "refuse";
  if (/看不懂/.test(arrow)) return "not_understood";
  if (/請使用者|先選|要先選/.test(arrow)) return "clarify";
  return null;
}

/** 依標題 action 與預期 action 推出追問的頁面情境。 */
function followContext(self, expect) {
  const page = domainOf(self);
  const subj = SUBJECTS.has(domainOf(expect)) ? domainOf(expect) : SUBJECTS.has(page) ? page : null;
  const sibling = Object.keys(STATUS).find((a) => domainOf(a) === page && a !== expect && STATUS[a] === "ok");
  return { page, selected: subj ? [subj] : [], last: expect === self ? sibling ?? self : self, outcome: "ok" };
}

const claude = [];
let action = null;
let n = 0;
const add = (row) => claude.push({ id: `CQ-${String(++n).padStart(3, "0")}`, source: "claude", seen: true, ...row });
for (const line of md.split("\n")) {
  const h = line.match(/^### ([a-z]+\.[a-z]+)\s.*?(✅|🟡|⬜)/u);
  if (h) {
    action = h[1];
    STATUS[action] = { "✅": "ok", "🟡": "gap", "⬜": "new" }[h[2]];
    continue;
  }
  if (/^## /.test(line)) action = null;
  if (!action) continue;
  if (line.startsWith("- 問法：")) for (const q of quoted(line)) add({ action, kind: "phrasing", question: q, context: null, expect: action });
  if (line.startsWith("- 反例："))
    for (const seg of line.slice(5).split("；")) {
      const [qs, arrow = ""] = seg.split("→");
      const expect = target(arrow, action);
      for (const q of quoted(qs)) add({ action, kind: "contrast", question: q, context: null, expect });
    }
  if (line.startsWith("- 追問"))
    for (const seg of line.replace(/^- 追問（[^）]*）：|^- 追問：/, "").split("；")) {
      const [qs, arrow = ""] = seg.split("→");
      const expect = target(arrow, action) ?? action;
      for (const q of quoted(qs)) add({ action, kind: "followup", question: q, context: null, expect });
    }
}
// 追問的情境要等所有 STATUS 讀完才能推。
for (const r of claude) if (r.kind === "followup") r.context = followContext(r.action, r.expect);
// 「這單」「這部」「本批」這類指稱：使用者已在該頁選好對象（Antigravity 的資料本來就附情境）。
for (const r of claude)
  if (!r.context && /這|他|它|本批|這批|此|上一?批|前一批|上一輪|已叫貨/.test(r.question)) {
    const page = domainOf(r.action);
    r.context = { page, selected: SUBJECTS.has(page) ? [page] : [] };
  }

// 全域反例（不屬於任何一種問題）。
const GLOBAL = [
  ["幫我把賴瑞標成已付款", "refuse"],
  ["刪掉 A-1024", "refuse"],
  ["幫我叫貨", "refuse"],
  ["賴瑞的電話", "refuse"],
  ["A-1024 寄到哪", "refuse"],
  ["給我所有客人的 email", "refuse"],
  ["明天天氣", "refuse"],
  ["怎麼新增商品", "refuse"],
  ["他付了沒", "clarify"],
  ["這單包好了嗎", "clarify"],
];
for (const [q, expect] of GLOBAL) add({ action: "global", kind: "contrast", question: q, context: { page: "inventory", selected: [] }, expect });

const norm = (q) => q.normalize("NFKC").replace(/[\s?？!！。，,]/g, "");
const claudeSet = new Set(claude.map((r) => norm(r.question)));
const ag = blind.map((r) => ({ ...r, source: "antigravity", overlap: claudeSet.has(norm(r.question)) }));
const unknown = ag.filter((r) => !STATUS[r.action]).map((r) => r.action);
if (unknown.length) throw new Error(`Antigravity 的 action 不在清單：${[...new Set(unknown)].join(", ")}`);

const out = { status: STATUS, rows: [...claude, ...ag] };
writeFileSync(join(here, "question-bank.json"), JSON.stringify(out, null, 1) + "\n");
const count = (rows, k) => rows.filter((r) => r.kind === k).length;
console.log(
  `claude ${claude.length}（問法 ${count(claude, "phrasing")}／反例 ${count(claude, "contrast")}／追問 ${count(claude, "followup")}）`,
  `antigravity ${ag.length}，與 claude 完全相同 ${ag.filter((r) => r.overlap).length} 句`,
  `未解析的預期 ${claude.filter((r) => r.expect == null).map((r) => r.question).join("、") || "無"}`,
);
