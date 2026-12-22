// 題庫測試：Claude 清單＋Antigravity 盲寫，共用 question-bank-judge.mts。
// 用法：node --experimental-strip-types --test inventory-assistant/claude/question-bank.test.mts
// 題庫有變動時先跑 build-question-bank.mjs 重新產生 question-bank.json。
import { test } from "node:test";
import assert from "node:assert/strict";
import { ROWS, judge } from "./question-bank-judge.mts";

for (const row of ROWS) {
  const name = `${row.id} ${row.action} ${row.kind}：${row.question}`;
  const v = judge(row);
  if (v.verdict === "todo") test(name, { todo: v.why ?? "尚未實作" }, () => {});
  else test(name, () => assert.equal(v.verdict, "pass", `${v.why}，實際 ${v.got}`));
}
