import assert from "node:assert/strict";
import test from "node:test";
import sample from "./sample.json" with { type: "json" };

const { products } = sample;
const posters = (scope) =>
  products.filter(
    (p) =>
      p.scope === scope && p.category === "海報" && !p.merged_into_product_id,
  );
const origin = (p) =>
  p.inventory_kind === "fanmade" || p.hasFanmadeDetails || p.country === "飯製"
    ? "fanmade"
    : (p.originEvidence ?? "unknown");
const totals = (rows) => [
  new Set(rows.map((r) => r.id)).size,
  rows.reduce((sum, r) => sum + r.stock, 0),
];
const a = posters("A");
test("獨立 ID、非負庫存與合併目標", () => {
  assert.equal(new Set(products.map((p) => p.id)).size, products.length);
  for (const p of products) {
    assert.ok(Number.isInteger(p.stock) && p.stock >= 0);
    if (p.merged_into_product_id)
      assert.ok(
        posters(p.scope).some((row) => row.id === p.merged_into_product_id),
      );
  }
  assert.deepEqual(totals(a), [6, 12]);
});
test("新舊飯製、零庫存、預留及跨庫", () => {
  const fan = (scope) => posters(scope).filter((p) => origin(p) === "fanmade");
  assert.deepEqual(totals(fan("A")), [3, 7]);
  assert.deepEqual(totals(fan("A").filter((p) => p.stock > 0)), [2, 7]);
  assert.deepEqual(
    fan("A")
      .filter((p) => p.stock === 0)
      .map((p) => p.id),
    ["F03"],
  );
  assert.deepEqual(totals(fan("B")), [1, 11]);
});
test("官方與來源未確認分開", () => {
  assert.deepEqual(totals(a.filter((p) => origin(p) === "official")), [2, 4]);
  assert.deepEqual(totals(a.filter((p) => origin(p) === "unknown")), [1, 1]);
});
test("共圖多工藝、國家、尺寸與缺漏", () => {
  const rows = a.filter((p) => p.name === "蕾潔");
  assert.equal(new Set(rows.map((p) => p.imageKey)).size, 1);
  assert.deepEqual(
    rows.flatMap((p) => p.poster_crafts ?? []),
    ["亮銀龍", "水波紋"],
  );
  assert.deepEqual(
    a.filter((p) => !p.poster_size).map((p) => p.id),
    ["J01"],
  );
  assert.deepEqual(
    totals(
      rows.filter(
        (p) =>
          p.country === "韓國" &&
          p.poster_size === "A3" &&
          p.poster_crafts?.includes("水波紋"),
      ),
    ),
    [1, 4],
  );
});
