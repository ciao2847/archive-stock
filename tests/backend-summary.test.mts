import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { sumStallSales } from "../src/lib/stall-sales.ts";

test("PostgreSQL summary matches Taipei checkout totals for one owner", async () => {
  const db = new PGlite();
  try {
    const owner = "11111111-1111-4111-8111-111111111111";
    await db.exec(`
 CREATE TABLE orders(id int PRIMARY KEY, owner_id uuid DEFAULT '${owner}', notes text DEFAULT '攤位掃碼結帳', payment_status text DEFAULT 'paid', status text DEFAULT 'packed', deleted_at timestamptz, created_at timestamptz, discount numeric, stall_payment_method text);
 CREATE TABLE order_items(order_id int, quantity int, unit_price numeric);
 INSERT INTO orders(id,created_at,discount,stall_payment_method) VALUES
 (1,'2026-12-02 16:00Z',1.25,'cash'), (2,'2026-12-03 15:59Z',null,null),
 (3,'2026-12-03 16:00Z',null,null),(4,'2026-12-03 12:00Z',null,null);
 UPDATE orders SET owner_id=gen_random_uuid() WHERE id=4;
 INSERT INTO order_items VALUES(1,2,3.50),(1,1,5),(2,3,2);
 `);
    const sql = readFileSync(
      new URL("../backend/summary.sql", import.meta.url),
      "utf8",
    );
    for (const date of ["2026-12-03", "2026-12-01"]) {
      const { rows } = await db.query<{ summary: unknown }>(sql, [owner, date]);
      assert.deepEqual(rows[0].summary, {
        date,
        ...sumStallSales(
          date === "2026-12-03"
            ? [
                {
                  discount: 1.25,
                  stall_payment_method: "cash",
                  order_items: [
                    { quantity: 2, unit_price: 3.5 },
                    { quantity: 1, unit_price: 5 },
                  ],
                },
                { order_items: [{ quantity: 3, unit_price: 2 }] },
              ]
            : [],
        ),
      });
    }
  } finally {
    await db.close();
  }
});
