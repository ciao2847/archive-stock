import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { build } from "esbuild";

const id = (n: number) =>
  `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;

test("packing queue excludes unpaid and partial orders, including mixed customers", async () => {
  const result = await build({
    entryPoints: ["src/components/packing/PackingQueue.tsx"],
    bundle: true,
    write: false,
    format: "esm",
    platform: "node",
    jsx: "automatic",
  });
  const { groupOrdersByCustomer } = await import(
    `data:text/javascript;base64,${Buffer.from(result.outputFiles[0].text).toString("base64")}`
  );
  const order = (n: number, payment: string, status = "待處理") => ({
    dbId: id(n),
    id: String(n),
    ownerId: id(1),
    customer: "同一顧客",
    customerKey: "same",
    customerContact: "",
    createdAt: "2026-12-17",
    status,
    payment,
    items: [],
    itemIds: ["item"],
    packedIds: [],
  });
  const groups = groupOrdersByCustomer([
    order(1, "待付款"),
    order(2, "部分付款"),
    order(3, "已付款"),
    order(4, "已付款", "已出貨"),
  ]);
  assert.equal(groups.length, 1);
  assert.deepEqual(
    groups[0].orders.map((o: { dbId: string }) => o.dbId),
    [id(3)],
  );
  assert.equal(groups[0].totalItems, 1);
});

test("database packing gates paid orders at start, scan and completion, including resumed packages", async () => {
  const db = new PGlite();
  try {
    await db.exec(`create role anon; create role authenticated; create schema auth; create schema private;
      create table auth.users(id uuid primary key);
      create function auth.uid() returns uuid language sql stable as $$select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid$$;`);
    const legacy = await readFile("supabase/legacy/schema.sql", "utf8");
    await db.exec(
      legacy
        .replace("create extension if not exists pgcrypto;", "")
        .split("create or replace function public.my_role()")[0],
    );
    await db.exec(`alter table orders add owner_id uuid, add deleted_at timestamptz;
      alter table customers add nickname text;
      alter table packing_scans add scan_method text;
      create table product_qr_labels(id uuid primary key default gen_random_uuid(),product_id uuid references products(id),token uuid unique default gen_random_uuid(),status text default 'active',created_at timestamptz default now(),used_order_id uuid,used_by uuid,used_at timestamptz);
      create function public.my_role() returns public.user_role language sql stable as $$select 'admin'::public.user_role$$;
      create function private.current_inventory_owner_id() returns uuid language sql stable as $$select auth.uid()$$;
      insert into auth.users values('${id(1)}'); insert into profiles(id,display_name,role) values('${id(1)}','Tester','admin');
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
    await db.exec(`insert into products(id,name,category,stock) values('${id(10)}','海報','海報',10);
      insert into customers(id,name,contact) values('${id(20)}','顧客','0912345678');
      insert into orders(id,owner_id,customer_id,payment_status,created_at) values
        ('${id(30)}','${id(1)}','${id(20)}','pending','2026-12-15'),
        ('${id(31)}','${id(1)}','${id(20)}','half_paid','2026-12-16');
      insert into order_items(id,order_id,product_id,quantity) values
        ('${id(40)}','${id(30)}','${id(10)}',1),('${id(41)}','${id(31)}','${id(10)}',1);
      insert into product_qr_labels(id,product_id) values('${id(50)}','${id(10)}'),('${id(51)}','${id(10)}');`);
    const key = (
      await db.query<{ key: string }>(
        `select customer_identity_key(name,nickname,contact) key from customers`,
      )
    ).rows[0].key;
    const start = () =>
      db.query<{ id: string }>("select create_packing_package($1,$2) id", [
        id(1),
        key,
      ]);
    await assert.rejects(start(), /customer has no pending items/);
    await db.exec(`insert into orders(id,owner_id,customer_id,payment_status,created_at) values('${id(32)}','${id(1)}','${id(20)}','paid','2026-12-17');
      insert into order_items(id,order_id,product_id,quantity) values('${id(42)}','${id(32)}','${id(10)}',1);`);
    const packageId = (await start()).rows[0].id;
    const progress = () =>
      db.query<{ data: { orders: Array<{ orderId: string }> } }>(
        "select get_packing_package_progress($1) data",
        [packageId],
      );
    assert.deepEqual(
      (await progress()).rows[0].data.orders.map((o) => o.orderId),
      [id(32)],
    );
    // Even when older unpaid orders share the product, a scan selects the paid order.
    const scan = () =>
      db.query<{ valid: boolean; order_id: string; reason: string }>(
        "select * from consume_product_for_package($1,$2,'manual_sku',null)",
        [packageId, id(10)],
      );
    const scanned = (await scan()).rows[0];
    assert.equal(scanned.valid, true);
    assert.equal(scanned.order_id, id(32));
    // A payment correction after scanning must block completion without consuming stock.
    await db.exec(
      `update orders set payment_status='pending' where id='${id(32)}'`,
    );
    await assert.rejects(start(), /customer has no pending items/);
    assert.equal((await scan()).rows[0].valid, false);
    assert.equal((await progress()).rows[0].data.orders.length, 0);
    await assert.rejects(
      db.query("select complete_packing_package($1)", [packageId]),
      /packing requires fully paid orders/,
    );
    await assert.rejects(
      db.query("select complete_order_packing($1)", [id(32)]),
      /packing requires fully paid orders/,
    );
    assert.equal(
      (await db.query<{ stock: number }>("select stock from products")).rows[0]
        .stock,
      10,
    );
    assert.equal(
      (
        await db.query<{ n: number }>(
          "select packed_quantity n from order_items where id=$1",
          [id(42)],
        )
      ).rows[0].n,
      0,
    );
    await db.exec(
      `update orders set payment_status='paid' where id='${id(32)}'`,
    );
    const complete = (
      await db.query<{ data: { completed: boolean; itemCount: number } }>(
        "select complete_packing_package($1) data",
        [packageId],
      )
    ).rows[0].data;
    assert.equal(complete.completed, true);
    assert.equal(complete.itemCount, 1);
    assert.equal(
      (await db.query<{ stock: number }>("select stock from products")).rows[0]
        .stock,
      9,
    );
    assert.deepEqual(
      (
        await db.query<{
          payment_status: string;
          scanned_quantity: number;
          packed_quantity: number;
        }>(
          "select o.payment_status,i.scanned_quantity,i.packed_quantity from orders o join order_items i on i.order_id=o.id where o.id in ($1,$2) order by o.id",
          [id(30), id(31)],
        )
      ).rows.map((x) => [
        x.payment_status,
        x.scanned_quantity,
        x.packed_quantity,
      ]),
      [
        ["pending", 0, 0],
        ["half_paid", 0, 0],
      ],
    );
  } finally {
    await db.close();
  }
});
