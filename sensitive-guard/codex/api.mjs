import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
const read = (file) =>
  JSON.parse(
    readFileSync(new URL("../" + file + ".json", import.meta.url), "utf8"),
  );
const fixed = "AI 助手沒有理解這個問題，請換個方式重新問。";
for (const rows of [
  read("claude/question-bank").rows,
  read("qa/blind-bank").cases,
]) {
  let blocked = 0;
  for (const row of rows) {
    const body = {
      inventory: "00000000-0000-4000-8000-000000000007",
      question: row.question,
      page: row.page ?? "inventory",
    };
    if (row.customerSelected)
      Object.assign(body, {
        subject: { kind: "customer", id: "m0" },
        last: "customer.purchases",
        outcome: "ok",
      });
    const response = await fetch("http://127.0.0.1:3217/api/assistant", {
      method: "POST",
      redirect: "error",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(body),
    });
    assert.equal(response.status, 200, row.id);
    const { data } = await response.json();
    // Layer 2: unanswerable person questions (e.g. "他是賴瑞嗎") get the fixed reply too.
    if ((row.expect ?? row.expected) === "block" || row.layer2) {
      assert.deepEqual(
        data,
        { state: "unsupported", message: fixed, suggestions: [] },
        row.id,
      );
      blocked++;
    } else assert.notEqual(data.message, fixed, row.id);
  }
  console.log(rows.length, "OK", blocked, "blocked");
}
