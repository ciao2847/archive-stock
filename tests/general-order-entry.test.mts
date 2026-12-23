import assert from "node:assert/strict";
import test from "node:test";
import { build } from "esbuild";
import { getPackingAddon } from "../src/lib/order-source.ts";

// 查任何一位客人，所有形式的訂單都要找得到：一般訂單與包貨追加訂單也進客人清單。
const load = async (entry: string) => {
  const bundle = await build({
    entryPoints: [entry],
    bundle: true,
    write: false,
    platform: "node",
    format: "esm",
  });
  return import(
    `data:text/javascript;base64,${Buffer.from(bundle.outputFiles[0].text).toString("base64")}`
  );
};
const { generalOrderEntry } = await load("src/lib/general-order-entry.ts");
const { adaptOrder } = await load("src/adapters/orderAdapter.ts");

const addonRow = {
  id: "9e1c",
  owner_id: "owner",
  order_no: "ORDER-000090",
  payment_status: "pending",
  status: "pending",
  created_at: "2026-12-18T03:55:17Z",
  notes: "包貨追加｜原訂單 HD-73617B3358｜包裹 PACK-000052",
  customers: { name: "賴瑞", nickname: null, contact: "0987555756" },
  order_items: [
    {
      id: "i1",
      quantity: 1,
      unit_price: 300,
      packed_quantity: 0,
      scanned_quantity: 0,
      products: { id: "p1", sku: "P1", name: "電次海報" },
    },
  ],
};

test("包貨追加的備註解析出原訂單與包裹，其他備註不算", () => {
  assert.deepEqual(getPackingAddon(addonRow.notes), {
    orderNo: "HD-73617B3358",
    packageNo: "PACK-000052",
  });
  assert.equal(getPackingAddon("攤位掃碼結帳"), null);
  assert.equal(getPackingAddon(null), null);
});

test("包貨追加訂單列進客人清單：編號、客人、電話、商品、原訂單、包裹都搜得到，未付款算未結清", () => {
  const entry = generalOrderEntry(adaptOrder(addonRow));
  for (const q of ["ORDER-000090", "賴瑞", "0987555756", "電次海報", "P1", "HD-73617B3358", "PACK-000052"])
    assert.ok(entry.searchText.includes(q), q);
  assert.equal(entry.unpaidAmount, 300);
  assert.equal(entry.row.status, "待付款");
  assert.equal(entry.row.amount, "$300");
  assert.match(entry.row.description, /^包貨追加 · 原訂單 HD-73617B3358 · 包裹 PACK-000052 · ORDER-000090 · /);
});

test("API 已解析好的 addon_of 優先；已付款與已取消的一般訂單不算未結清", () => {
  const paid = adaptOrder({
    ...addonRow,
    notes: undefined,
    payment_status: "paid",
    addon_of: { orderNo: "HD-X", packageNo: "PACK-1" },
  });
  assert.deepEqual(paid.addonOf, { orderNo: "HD-X", packageNo: "PACK-1" });
  assert.equal(generalOrderEntry(paid).unpaidAmount, 0);

  const cancelled = generalOrderEntry(
    adaptOrder({ ...addonRow, notes: "一般私訊訂單", status: "cancelled" }),
  );
  assert.equal(cancelled.unpaidAmount, 0);
  assert.equal(cancelled.row.status, "已撤銷");
  assert.match(cancelled.row.description, /^一般訂單 · ORDER-000090/);
});
