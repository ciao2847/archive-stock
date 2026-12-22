import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createApp } from "../dist/app.js";

test("private checkout endpoint validates requests and returns today's sales", async (t) => {
  const db = new PGlite();
  t.after(() => db.close());
  const fixture = readFileSync(
    new URL("../local.sql", import.meta.url),
    "utf8",
  );
  await db.exec(fixture.replace(":'reader_password'", "'test'"));
  const key = "k".repeat(32);
  const app = await createApp(db, key);
  t.after(() => app.close());
  await app.listen(0, "127.0.0.1");
  const url = (await app.getUrl()) + "/api/checkout/summary?ownerId=";
  const headers = { Authorization: "Bearer " + key };
  assert.equal((await fetch(url)).status, 401);
  assert.equal((await fetch(url + "invalid", { headers })).status, 400);
  const response = await fetch(url + "11111111-1111-4111-8111-111111111111", {
    headers,
  });
  assert.equal(response.status, 200);
  assert.match(response.headers.get("cache-control"), /no-store/);
  const sales = await response.json();
  assert.equal(sales.revenue, 195);
  assert.equal(sales.itemCount, 2);
  assert.equal(sales.orderCount, 1);
  assert.equal(sales.discount, 5);
});
