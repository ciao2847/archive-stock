import assert from "node:assert/strict";
import test from "node:test";
import {
  productStatusWithReservations,
  readProductReservations,
} from "../src/lib/product-reservations.ts";
import type { SupabaseClient } from "@supabase/supabase-js";

test("inventory status reflects remaining reservations instead of stale product status", () => {
  assert.equal(productStatusWithReservations("in_stock", 1, 1), "reserved");
  assert.equal(productStatusWithReservations("in_stock", 10, 2), "reserved");
  assert.equal(productStatusWithReservations("reserved", 1, 0), "in_stock");
  assert.equal(productStatusWithReservations("in_stock", 1, 0), "in_stock");
  assert.equal(productStatusWithReservations("packed", 0, 1), "packed");
  assert.equal(productStatusWithReservations("shipped", 0, 0), "shipped");
});

test("reservation reader paginates active visible orders and keeps scanned items reserved until packed", async () => {
  let page = 0;
  const calls: unknown[][] = [];
  const rows = [
    ...Array.from({ length: 499 }, (_, n) => ({
      id: String(n),
      product_id: "one",
      quantity: 1,
      packed_quantity: 0,
    })),
    { id: "cursor", product_id: null, quantity: 9, packed_quantity: 0 },
  ];
  const db = {
    from(table: string) {
      assert.equal(table, "order_items");
      const query = {
        select(value: string) {
          assert.match(value, /orders!inner/);
          return query;
        },
        in(field: string, values: string[]) {
          calls.push([field, values]);
          return query;
        },
        is(field: string, value: null) {
          calls.push([field, value]);
          return query;
        },
        order() {
          return query;
        },
        limit() {
          return query;
        },
        gt(field: string, cursor: string) {
          assert.deepEqual([field, cursor], ["id", "cursor"]);
          return query;
        },
        then(resolve: (result: unknown) => void) {
          resolve({
            data:
              page++ === 0
                ? rows
                : [
                    {
                      id: "last",
                      product_id: "one",
                      quantity: 5,
                      packed_quantity: 2,
                    },
                  ],
            error: null,
          });
        },
      };
      return query;
    },
  } as unknown as SupabaseClient;
  assert.equal((await readProductReservations(db)).get("one"), 502);
  assert.equal(page, 2);
  assert.deepEqual(calls[0], ["orders.status", ["pending", "packing"]]);
  assert.deepEqual(calls[1], ["orders.deleted_at", null]);
});
