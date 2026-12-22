import { test } from "node:test";
import assert from "node:assert/strict";
import { questions } from "../contract.ts";
import { recommend } from "./recommend.ts";
const all = new Set(Object.keys(questions));
const input = {
  page: "customer",
  selected: ["customer"],
  authorized: true,
  allowed: all,
  available: all,
};
for (const page of [
  "customer",
  "character",
  "procurement",
  "product",
  "work",
  "order",
  "finance",
  "inventory",
  "orders",
]) {
  test(page + " 首次推薦依頁面提供三題", () => {
    const r = recommend({ ...input, page, selected: [page] });
    assert.equal(new Set(r.map((x) => x.question)).size, 3);
    assert.ok(r.every((x) => x.action.startsWith(page + ".")));
  });
}
test("未授權、切庫清空選取、未實作來源、候選不足", () => {
  assert.deepEqual(recommend({ ...input, authorized: false }), []);
  const allowed = new Set([
    "customer.payments",
    "inventory.empty",
    "inventory.fanmade",
  ]);
  const available = new Set(["customer.payments", "inventory.empty"]);
  assert.deepEqual(
    recommend({ ...input, selected: [], allowed, available }).map(
      (x) => x.action,
    ),
    ["inventory.empty"],
  );
});
test("不重複上一題，外部排序不得添加權限或改寫文案", () => {
  const allowed = new Set([
    "customer.shipping",
    "customer.purchases",
    "inventory.empty",
    "inventory.available",
  ]);
  const r = recommend({ ...input, last: "customer.purchases", allowed }, () => [
    "customer.payments",
    "customer.shipping",
    "customer.shipping",
    "customer.purchases",
    "無效",
  ]);
  assert.deepEqual(
    r.map((x) => x.action),
    ["customer.shipping", "inventory.available", "inventory.empty"],
  );
});
test("從商品查詢轉往授權的作品問題", () => {
  const r = recommend({
    ...input,
    page: "product",
    selected: ["product", "work"],
    last: "work.products",
  });
  assert.equal(r[0].action, "work.stock");
  assert.ok(!r.some((x) => x.action === "work.products"));
});
