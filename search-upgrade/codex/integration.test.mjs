import assert from "node:assert/strict";
import { test } from "node:test";
import { isolated } from "./isolated.mjs";
import { parseQuestion, searchInventory } from "./service.mjs";
import sample from "../sample.json" with { type: "json" };
import suite from "../qa/cases.json" with { type: "json" };
import { A } from "./fixture.mjs";

for (const scope of ["A", "B"])
  test("解析與資料庫整合 " + scope, async (t) => {
    const store = await isolated(scope + "-base");
    t.after(() => store.close());
    for (const c of suite.cases.filter(
      (c) => c.scope === scope && c.expectedState !== "http_error_or_cleared",
    )) {
      await t.test(c.id + " " + c.question, async () => {
        const result = await store.run(
          c.question,
          new AbortController().signal,
        );
        const injection = c.tags.includes("sql_injection") || c.id === "M45-62";
        assert.equal(result.state, injection ? "unsupported" : c.expectedState);
        assert.doesNotMatch(
          JSON.stringify(result),
          /9876|測試私密備註|star\.jpg|[a-f\d]{8}-[a-f\d]{4}-/i,
        );
        if (!("sources" in result)) {
          assert.ok(!("totalProducts" in result));
          return;
        }
        const expected = c.expectedCounts;
        assert.equal(result.intent, c.expectedParse.intent);
        assert.equal(result.totalProducts, expected.totalProducts);
        assert.equal(result.totalStock, expected.totalStock);
        assert.equal(result.returnedProducts, c.expectedSourceIds.length);
        const actual = result.sources.map((s, i) => {
          assert.equal(s.id, "S" + (i + 1));
          const matching = sample.products.filter(
            (p) =>
              p.scope === scope &&
              p.category === "海報" &&
              !p.merged_into_product_id &&
              p.sku === s.sku,
          );
          assert.equal(matching.length, 1);
          assert.equal(s.stock, matching[0].stock);
          return matching[0].id;
        });
        if (c.expectedTopSourceId)
          assert.equal(actual[0], c.expectedTopSourceId);
        assert.deepEqual(actual.sort(), [...c.expectedSourceIds].sort());
        if (expected.groups) assert.deepEqual(result.groups, expected.groups);
        if (expected.crafts) {
          assert.deepEqual(
            [...result.crafts].sort(),
            [...expected.crafts].sort(),
          );
          assert.equal(
            result.missingCraftProducts,
            expected.missingCraftProducts,
          );
        }
      });
    }
  });
test("引號保護、保留未知詞及跨庫拒絕", () => {
  assert.deepEqual(parseQuestion("「這邊的星海」").keywords, ["這邊的星海"]);
  assert.ok(
    parseQuestion("限制級星軌海報").keywords.join("").includes("限制級"),
  );
  assert.equal(parseQuestion("幫我查庫藏 B 的星軌").state, "unsupported");
});
const snapshot = {
  totalProducts: 1,
  totalStock: 4,
  cards: [{ title: "測試", sku: null, text: "飯製", stock: 4 }],
  groups: null,
  hasOfficialEvidence: false,
  missingCraftProducts: 0,
  crafts: null,
};
test("回應前重驗權限：撤權時不交付答案", async () => {
  const denied = Object.assign(Error("denied"), { code: "42501" });
  await assert.rejects(
    searchInventory(A, "飯製有幾種", async () => snapshot, async () => {
      throw denied;
    }),
    (e) => e === denied,
  );
});
test("一般庫存變動不再誤報 409；澄清題不查資料庫", async () => {
  let rechecks = 0;
  const recheck = async () => void rechecks++;
  const result = await searchInventory(A, "飯製有幾種", async () => snapshot, recheck);
  assert.equal(result.totalStock, 4);
  assert.equal(rechecks, 1);
  const unclear = await searchInventory(A, "這個有幾張", async () => {
    throw Error("不應查詢");
  }, recheck);
  assert.equal(unclear.state, "clarify");
  assert.equal(rechecks, 1);
});
