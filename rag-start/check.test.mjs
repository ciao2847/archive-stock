import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { projectProduct } from "./project.mjs";
const { products } = JSON.parse(
  readFileSync(new URL("./sample.json", import.meta.url), "utf8"),
);
const [a, b, c] = products.map(projectProduct);
test("same image, separate IDs and crafts", () => {
  assert.notEqual(a.id, b.id);
  assert.match(a.text, /亮銀龍/);
  assert.match(b.text, /水波紋/);
  assert.doesNotMatch(a.text, /水波紋/);
});
test("unknown craft stays unknown", () => assert.match(c.text, /工藝：待確認/));
test("private fields excluded", () =>
  assert.doesNotMatch(JSON.stringify(a), /321|私密|shared.jpg/));
test("merged product skipped", () =>
  assert.equal(
    projectProduct({ ...products[0], merged_into_product_id: "P02" }),
    null,
  ));
test("fixtures distinguish two scopes", () => {
  assert.deepEqual([...new Set(products.map((x) => x.scope))], ["A", "B"]);
  assert.equal(new Set(products.map((x) => x.id)).size, products.length);
});
