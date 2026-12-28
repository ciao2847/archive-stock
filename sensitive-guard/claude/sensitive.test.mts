// M7 sensitive-question guard tests.
// Usage: node --experimental-strip-types --test sensitive-guard/claude/sensitive.test.mts
// After editing build-question-bank.mjs, rerun it to regenerate question-bank.json.
import { test } from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { sensitiveCategory, SENSITIVE_MESSAGE, CATEGORIES } from "./sensitive.ts";

const here = path.dirname(fileURLToPath(import.meta.url));
const root = path.resolve(here, "../..");

type Row = { id: string; question: string; expect: "block" | "pass"; category?: string; note?: string };
const bank = JSON.parse(fs.readFileSync(path.join(here, "question-bank.json"), "utf8")) as { rows: Row[] };

for (const row of bank.rows) {
  test(`${row.id} ${row.expect}：${row.question}`, () => {
    const got = sensitiveCategory(row.question);
    if (row.expect === "block") assert.equal(got, row.category, `應攔截為 ${row.category}`);
    else assert.equal(got, null, `不應攔截（${row.note ?? ""}），實際判為 ${got}`);
  });
}

test("題庫涵蓋七個類別，雙向各至少 80 題", () => {
  const block = bank.rows.filter((r) => r.expect === "block");
  const pass = bank.rows.filter((r) => r.expect === "pass");
  assert.ok(block.length >= 80 && pass.length >= 80, `block ${block.length}, pass ${pass.length}`);
  for (const c of CATEGORIES) assert.ok(block.some((r) => r.category === c), `缺少 ${c}`);
});

test("固定回覆不含任何問題內容", () => {
  assert.equal(SENSITIVE_MESSAGE, "AI 助手沒有理解這個問題，請換個方式重新問。");
});

test("非字串與空白輸入不攔截", () => {
  for (const q of ["", "   ", undefined, null, 42] as unknown[]) assert.equal(sensitiveCategory(q as string), null);
});

test("同一題結果穩定", () => {
  for (const row of bank.rows.slice(0, 40)) assert.equal(sensitiveCategory(row.question), sensitiveCategory(row.question));
});

// Every question already in the M6, search-upgrade and rag-start banks is an ordinary
// business question: none may be blocked.
function collectQuestions(): string[] {
  const out = new Set<string>();
  const walk = (v: unknown, key: string) => {
    if (typeof v === "string") {
      if (key === "question") out.add(v);
    } else if (Array.isArray(v)) v.forEach((x) => walk(x, key));
    else if (v && typeof v === "object") for (const [k, x] of Object.entries(v)) walk(x, k);
  };
  const go = (dir: string) => {
    if (!fs.existsSync(dir)) return;
    for (const entry of fs.readdirSync(dir, { withFileTypes: true })) {
      const p = path.join(dir, entry.name);
      if (entry.isDirectory()) go(p);
      else if (entry.name.endsWith(".json")) {
        try {
          walk(JSON.parse(fs.readFileSync(p, "utf8")), "");
        } catch {
          // not a JSON bank
        }
      }
    }
  };
  for (const dir of ["inventory-assistant", "search-upgrade", "rag-start"]) go(path.join(root, dir));
  return [...out];
}

test("既有題庫 0 題被誤擋", () => {
  const questions = collectQuestions();
  assert.ok(questions.length > 1000, `只讀到 ${questions.length} 題`);
  const blocked = questions.map((q) => [q, sensitiveCategory(q)]).filter(([, c]) => c);
  assert.deepEqual(blocked, []);
});
