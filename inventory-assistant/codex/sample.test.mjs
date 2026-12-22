import assert from "node:assert/strict";
import test from "node:test";
import data from "../sample.json" with { type: "json" };

test("同名客人不合併，已付清與已出貨分開", () => {
  const names = data.customers.filter(
    (c) => c.scope === "A" && c.display === "小晴",
  );
  assert.equal(names.length, 2);
  const orders = data.orders.filter(
    (o) => o.scope === "A" && o.buyer === "C1" && o.status !== "cancelled",
  );
  assert.equal(
    orders.reduce((sum, o) => sum + o.due - o.paid, 0),
    120,
  );
  assert.equal(
    orders.reduce((sum, o) => sum + o.qty - o.packed, 0),
    4,
  );
});
test("進行中批次依表單與付款區分，歷史快照獨立", () => {
  const rows = data.orders.filter(
    (o) =>
      o.scope === "A" &&
      o.form === "T1" &&
      o.round === "current" &&
      o.status !== "cancelled",
  );
  const sum = (orders) => orders.reduce((n, o) => n + o.qty, 0);
  assert.equal(sum(rows.filter((o) => o.paid >= o.due)), 3);
  assert.equal(sum(rows.filter((o) => o.paid < o.due)), 2);
  assert.equal(
    data.closedSnapshots.find((r) => r.scope === "A" && r.form === "T1").qty,
    6,
  );
});
test("同名角色依作品消歧，庫存分單位", () => {
  const ids = data.characters
    .filter((r) => r.name === "小藍" && r.work === "W1")
    .map((r) => r.id);
  assert.deepEqual(
    data.products
      .filter((p) => p.scope === "A" && ids.includes(p.character))
      .map((p) => [p.stock, p.unit]),
    [
      [5, "張"],
      [2, "個"],
    ],
  );
});
