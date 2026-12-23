import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { sortNewestFirst } from "../src/lib/newest-first.ts";

const bundle = await build({
  entryPoints: ["src/adapters/orderAdapter.ts"],
  bundle: true,
  write: false,
  platform: "node",
  format: "esm",
});
const { adaptOrder } = await import(
  `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
);

const base = {
  id: "1581fe54-0a41-478c-afe9-b6530dc57979",
  owner_id: "owner",
  order_no: "ORDER-000064",
  payment_status: "paid",
  status: "packed",
  created_at: "2026-11-08T09:52:00Z",
  notes: "攤位掃碼結帳",
  customers: { name: "攤位現場客人", nickname: null, contact: null },
};

test("a stall order with only a hand-typed line keeps its amount", () => {
  const order = adaptOrder({
    ...base,
    discount: "0.00",
    order_items: [
      { id: "i1", quantity: 1, scanned_quantity: 0, packed_quantity: 1, unit_price: 12506, manual_name: "臨時海報", products: null },
    ],
  });
  assert.equal(order.total, 12506);
  assert.deepEqual(order.items, []);
});

test("the amount adds product and hand-typed lines, less the discount", () => {
  const order = adaptOrder({
    ...base,
    discount: 100.5,
    order_items: [
      { id: "i1", quantity: 2, scanned_quantity: 0, packed_quantity: 2, unit_price: 300, products: { id: "p1", sku: "A-1", name: "海報" } },
      { id: "i2", quantity: 1, scanned_quantity: 0, packed_quantity: 1, unit_price: 50.25, manual_name: "臨時海報", products: null },
    ],
  });
  assert.equal(order.total, 549.75);
  assert.equal(order.items.length, 1);
});

test("hand-typed line names and the order time are kept for search and sorting", () => {
  const order = adaptOrder({
    ...base,
    order_items: [
      { id: "i1", quantity: 1, scanned_quantity: 0, packed_quantity: 1, unit_price: 12506, manual_name: "臨時海報", products: null },
      { id: "i2", quantity: 1, scanned_quantity: 0, packed_quantity: 1, unit_price: 300, manual_name: "ignored", products: { id: "p1", sku: "A-1", name: "海報" } },
    ],
  });
  assert.deepEqual(order.manualItemNames, ["臨時海報"]);
  assert.equal(order.placedAt, "2026-11-08T09:52:00Z");
});

test("stall orders sort among customers by time instead of staying on top", () => {
  const sorted = sortNewestFirst(
    [
      { key: "stall:old", time: "2026-11-08T09:52:00Z" },
      { key: "claim:new", time: "2026-12-20T01:00:00Z" },
      { key: "no-time", time: undefined },
      { key: "claim:mid", time: "2026-12-01T01:00:00Z" },
    ],
    (item: { time?: string }) => item.time,
  ).map((item: { key: string }) => item.key);
  assert.deepEqual(sorted, ["claim:new", "claim:mid", "stall:old", "no-time"]);
});
