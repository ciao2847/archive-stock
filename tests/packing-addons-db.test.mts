import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import type {
  PackingAddonData,
  PackingAddonProduct,
} from "../src/lib/packing-addons.ts";
const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
async function setup() {
  const db = new PGlite();
  await db.exec(`create role anon; create role authenticated; create schema auth; create schema private; create table auth.users(id uuid primary key);
 create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
  const legacy = await readFile("supabase/legacy/schema.sql", "utf8");
  await db.exec(
    legacy
      .replace("create extension if not exists pgcrypto;", "")
      .split("create or replace function public.my_role()")[0],
  );
  await db.exec(`create table inventory_databases(id uuid primary key,name text);
 alter table profiles add inventory_owner_id uuid;
 alter table products add owner_id uuid,add merged_into_product_id uuid;
 alter table orders add owner_id uuid,add deleted_at timestamptz,add created_by uuid,add sales_channel text default 'direct',add discount numeric default 0,add shipping_income numeric default 0,add platform_fee numeric default 0,add seller_shipping_cost numeric default 0;
 alter table customers add nickname text;
 alter table order_items add unit_price numeric default 0;
 alter table packing_scans add scan_method text;
 create table product_qr_labels(id uuid primary key default gen_random_uuid(),product_id uuid references products(id),token uuid unique default gen_random_uuid(),status text default 'active',created_at timestamptz default now(),used_order_id uuid,used_by uuid,used_at timestamptz);
 create function public.my_role() returns public.user_role language sql stable as $$select role from public.profiles where id=auth.uid()$$;
 create function private.current_inventory_owner_id() returns uuid language sql stable as $$select inventory_owner_id from public.profiles where id=auth.uid()$$;
 insert into auth.users values('${id(1)}'),('${id(2)}');
 insert into inventory_databases values('${id(1)}','First'),('${id(2)}','Other');
 insert into profiles(id,display_name,role,inventory_owner_id) values('${id(1)}','Tester','admin','${id(1)}'),('${id(2)}','Other','staff','${id(2)}');
 select set_config('request.jwt.claim.sub','${id(1)}',false);`);
  await db.exec(
    await readFile(
      "supabase/migrations/20260910031116_customer_centered_packing.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261217074949_packing_paid_orders_only.sql",
      "utf8",
    ),
  );
  await db.exec(
    await readFile(
      "supabase/migrations/20261217080837_packing_addon_checkout.sql",
      "utf8",
    ),
  );
  await db.exec(`insert into products(id,owner_id,name,category,stock,price) values('${id(10)}','${id(1)}','海報','海報',6,350),('${id(11)}','${id(2)}','其他庫藏','海報',6,350);
 insert into customers(id,name,contact) values('${id(20)}','顧客','0912345678');
 insert into orders(id,owner_id,customer_id,payment_status) values('${id(30)}','${id(1)}','${id(20)}','paid');
 insert into order_items(id,order_id,product_id,quantity,unit_price) values('${id(40)}','${id(30)}','${id(10)}',1,350);
 insert into product_qr_labels(id,product_id,token) values('${id(50)}','${id(10)}','${id(60)}'),('${id(51)}','${id(10)}','${id(61)}'),('${id(52)}','${id(10)}','${id(62)}'),('${id(53)}','${id(10)}','${id(63)}');`);
  const key = (
    await db.query<{ key: string }>(
      `select customer_identity_key(name,nickname,contact) key from customers`,
    )
  ).rows[0].key;
  const pkg = (
    await db.query<{ id: string }>("select create_packing_package($1,$2) id", [
      id(1),
      key,
    ])
  ).rows[0].id;
  const call = async <T = PackingAddonData & PackingAddonProduct,>(
    action: string,
    input: unknown = {},
  ) =>
    (
      await db.query<{ data: T }>(
        "select manage_packing_addons($1,$2,$3::jsonb) data",
        [pkg, action, JSON.stringify(input)],
      )
    ).rows[0].data;
  return { db, pkg, call };
}

test("additional orders reserve available stock, recover across reloads and cancel without changing the original", async () => {
  const { db, pkg, call } = await setup();
  try {
    const original = (
      await db.query("select row_to_json(o) data from orders o where id=$1", [
        id(30),
      ])
    ).rows[0];
    assert.equal((await call("inspect", { value: "A000001" })).available, 5);
    await assert.rejects(
      call("inspect", { value: "A000002" }),
      /addon product not found/,
    );
    const input = {
      requestId: id(100),
      value: "A000001",
      quantity: 2,
      unitPrice: 300,
    };
    const first = await call("add", input);
    const orderId = first.addons[0].orderId;
    assert.equal(first.addons[0].state, "pending");
    assert.equal(first.addons[0].amount, 600);
    assert.equal(first.addons[0].parentOrderId, id(30));
    assert.equal((await call("add", input)).addons.length, 1);
    await assert.rejects(
      call("add", { ...input, quantity: 1 }),
      /addon request changed/,
    );
    assert.equal((await call("inspect", { value: "A000001" })).available, 3);
    await assert.rejects(
      call("add", { ...input, requestId: id(101), quantity: 4 }),
      /insufficient addon stock/,
    );
    assert.equal((await call("list")).addons.length, 1);
    await assert.rejects(
      db.query("update orders set payment_status='paid' where id=$1", [
        orderId,
      ]),
      /manage additional orders from packing/,
    );
    await assert.rejects(
      db.query("update order_items set unit_price=1 where order_id=$1", [
        orderId,
      ]),
      /manage additional orders from packing/,
    );
    // Pending additions block completing even the original paid goods; the transaction rolls back stock.
    await db.query(
      "select * from consume_product_for_package($1,$2,'manual_sku',null)",
      [pkg, id(10)],
    );
    await assert.rejects(
      db.query("select complete_packing_package($1)", [pkg]),
      /unpaid additions remain/,
    );
    assert.equal(
      (
        await db.query<{ stock: number }>(
          "select stock from products where id=$1",
          [id(10)],
        )
      ).rows[0].stock,
      6,
    );
    await call("cancel", { orderId });
    await call("cancel", { orderId });
    assert.equal((await call("inspect", { value: "A000001" })).available, 5);
    assert.deepEqual(
      (
        await db.query("select row_to_json(o) data from orders o where id=$1", [
          id(30),
        ])
      ).rows[0],
      original,
    );
    await db.query("select set_config('request.jwt.claim.sub',$1,false)", [
      id(2),
    ]);
    await assert.rejects(call("list"), /packing package not found/);
  } finally {
    await db.close();
  }
});

test("full additional payment scans the exact new order once, keeps receipts, and deducts stock only at packing", async () => {
  const { db, pkg, call } = await setup();
  try {
    const result = await call("add", {
      requestId: id(100),
      value: id(61),
      quantity: 2,
      unitPrice: 300,
    });
    const orderId = result.addons[0].orderId;
    await assert.rejects(
      call("add", {
        requestId: id(101),
        value: id(61),
        quantity: 1,
        unitPrice: 300,
      }),
      /label is already reserved/,
    );
    const payment = {
      requestId: id(102),
      orderIds: [orderId],
      amount: 600,
      method: "cash",
    };
    await assert.rejects(
      call("checkout", { ...payment, amount: 300 }),
      /payment must equal total/,
    );
    assert.equal((await call("list")).addons[0].state, "pending");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from private.packing_addon_payments",
        )
      ).rows[0].n,
      0,
    );
    const paid = await call("checkout", payment);
    assert.equal(paid.addons[0].state, "paid");
    assert.equal(paid.addons[0].paymentMethod, "cash");
    assert.equal((await call("checkout", payment)).addons.length, 1);
    await assert.rejects(
      call("checkout", { ...payment, requestId: id(103) }),
      /addon orders changed/,
    );
    await assert.rejects(
      call("cancel", { orderId }),
      /paid addon cannot be cancelled/,
    );
    assert.deepEqual(
      (
        await db.query<{ order_id: string; quantity: number }>(
          "select order_id,quantity from packing_package_items where package_id=$1",
          [pkg],
        )
      ).rows,
      [{ order_id: orderId, quantity: 2 }],
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select scanned_quantity n from order_items where id=$1",
          [id(40)],
        )
      ).rows[0].n,
      0,
      "old order for the same SKU must not consume the addition scan",
    );
    assert.equal(
      (
        await db.query<{ stock: number }>(
          "select stock from products where id=$1",
          [id(10)],
        )
      ).rows[0].stock,
      6,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from private.packing_addon_payments",
        )
      ).rows[0].n,
      1,
    );
    const complete = (
      await db.query<{ data: { itemCount: number } }>(
        "select complete_packing_package($1) data",
        [pkg],
      )
    ).rows[0].data;
    assert.equal(complete.itemCount, 2);
    assert.equal(
      (
        await db.query<{ stock: number }>(
          "select stock from products where id=$1",
          [id(10)],
        )
      ).rows[0].stock,
      4,
    );
    assert.equal(
      (await call("checkout", payment)).addons[0].state,
      "paid",
      "completed packages allow idempotent receipt lookup",
    );
  } finally {
    await db.close();
  }
});

test("unavailable labels roll back the complete receipt, payment state and all scan changes", async () => {
  const { db, call } = await setup();
  try {
    const draft = await call("add", {
      requestId: id(100),
      value: id(61),
      quantity: 2,
      unitPrice: 350,
    });
    await db.exec("update product_qr_labels set status='revoked'");
    await assert.rejects(
      call("checkout", {
        requestId: id(101),
        orderIds: [draft.addons[0].orderId],
        amount: 700,
        method: "transfer",
      }),
      /addon label is unavailable/,
    );
    assert.equal((await call("list")).addons[0].state, "pending");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from private.packing_addon_payments",
        )
      ).rows[0].n,
      0,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from packing_package_items",
        )
      ).rows[0].n,
      0,
    );
  } finally {
    await db.close();
  }
});

test("refunds retain payment evidence, release labels and reservations, and are idempotent", async () => {
  const { db, pkg, call } = await setup();
  try {
    const draft = await call("add", {
      requestId: id(100),
      value: id(61),
      quantity: 1,
      unitPrice: 350,
    });
    const orderId = draft.addons[0].orderId;
    const blocked = await db.query<{ valid: boolean; reason: string }>(
      "select * from consume_product_for_package($1,$2,'qr',$3)",
      [pkg, id(10), id(51)],
    );
    assert.equal(blocked.rows[0].valid, false);
    assert.equal(blocked.rows[0].reason, "addon_label_reserved");
    await call("checkout", {
      requestId: id(101),
      orderIds: [orderId],
      amount: 350,
      method: "transfer",
    });
    await assert.rejects(
      db.query(
        "insert into order_items(order_id,product_id,quantity,unit_price) values($1,$2,1,1)",
        [orderId, id(11)],
      ),
      /manage additional orders from packing/,
    );
    const refund = {
      requestId: id(102),
      orderId,
      amount: 350,
      method: "transfer",
    };
    await assert.rejects(
      call("refund", { ...refund, amount: 100 }),
      /refund must equal total/,
    );
    assert.equal((await call("refund", refund)).addons[0].state, "refunded");
    assert.equal((await call("refund", refund)).addons[0].state, "refunded");
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from private.packing_addon_payments",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from private.packing_addon_refunds",
        )
      ).rows[0].n,
      1,
    );
    assert.equal(
      (
        await db.query<{ status: string }>(
          "select status from product_qr_labels where id=$1",
          [id(51)],
        )
      ).rows[0].status,
      "active",
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select count(*)::int n from packing_package_items where package_id=$1",
          [pkg],
        )
      ).rows[0].n,
      0,
    );
    assert.equal((await call("inspect", { value: "A000001" })).available, 5);
    assert.equal(
      (
        await db.query<{ stock: number }>(
          "select stock from products where id=$1",
          [id(10)],
        )
      ).rows[0].stock,
      6,
    );
    assert.equal(
      (
        await db.query<{ is_valid: boolean }>(
          "select is_valid from packing_scans where order_id=$1",
          [orderId],
        )
      ).rows[0].is_valid,
      false,
    );
  } finally {
    await db.close();
  }
});
