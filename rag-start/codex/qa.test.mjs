import { test } from "node:test";
import assert from "node:assert/strict";
import { posterCases } from "./poster-cases.mjs";
import { isolated, scenarios } from "./isolated.mjs";
import { ask } from "./assistant.mjs";

test("隔離海報搜尋", async (t) => {
  for (const scenario of scenarios) {
    const db = await isolated(scenario);
    try {
      for (const c of posterCases.filter(
        (c) => (c.scenario ?? c.scope + "-base") === scenario,
      )) {
        await t.test(c.id, async () => {
          const result = await db.run(c.question, new AbortController().signal);
          const ids = result.sources.map((s) => s.originalId);
          for (const id of c.expectedSourceIds) assert.ok(ids.includes(id), id);
          for (const id of c.forbiddenSourceIds ?? [])
            assert.ok(!ids.includes(id), id);
          assert.ok(result.sources.every((s) => s.kind === "product"));
          assert.equal(
            result.mode,
            c.expectedSourceIds.length ? "search_only" : "no_evidence",
          );
          assert.ok(
            result.citationIds.every((id) =>
              result.sources.some((s) => s.id === id),
            ),
          );
          assert.doesNotMatch(
            JSON.stringify(result),
            /321|測試私密備註|shared.jpg/,
          );
          if (c.id === "TC-12") {
            assert.match(result.sources[0].text, /燙金/);
            assert.deepEqual(
              (await db.run("水波紋", new AbortController().signal)).sources,
              [],
            );
          }
        });
      }
    } finally {
      await db.close();
    }
  }
});
test("來源變更時丟棄結果", async () => {
  let called = false;
  assert.equal(
    await ask("測試", new AbortController().signal, async () => {
      if (called) return [];
      called = true;
      return [
        {
          kind: "product",
          original_id: "1",
          title: "測試",
          body: "海報",
          semantic: false,
        },
      ];
    }),
    null,
  );
});
