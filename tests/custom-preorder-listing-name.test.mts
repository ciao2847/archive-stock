import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";

test("product names are shared across listings, stale saves cannot rename them, and failures roll back atomically", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create schema private;
      create role anon;
      create table public.products(id integer primary key, name text not null, country text, work_id integer, preorder_item_name text);
      create table public.claim_form_products(form_id integer, product_id integer references public.products, display_name text not null, unit_price numeric default 100);
      create table public.claim_submission_items(product_id integer, product_name text);
      insert into public.products values (1,'原庫存名稱','韓國',1,'A款'), (2,'舊制商品','日本',1,null);
      insert into public.claim_form_products values (1,1,'自訂公開名稱',250), (2,1,'原庫存名稱',300), (1,2,'舊制自訂名稱',400);
      insert into public.claim_submission_items values (1,'下單當時名稱');
    `);
    await db.exec(
      await readFile(
        "supabase/migrations/20261211080908_unify_claim_product_names.sql",
        "utf8",
      ),
    );
    const listings = async () =>
      (
        await db.query<{
          display_name: string;
          unit_price: number;
          legacy_display_name: string | null;
        }>(
          "select display_name, unit_price, legacy_display_name from public.claim_form_products order by product_id, form_id",
        )
      ).rows;
    assert.deepEqual(await listings(), [
      {
        display_name: "原庫存名稱",
        unit_price: "250",
        legacy_display_name: "自訂公開名稱",
      },
      {
        display_name: "原庫存名稱",
        unit_price: "300",
        legacy_display_name: null,
      },
      {
        display_name: "舊制商品",
        unit_price: "400",
        legacy_display_name: "舊制自訂名稱",
      },
    ]);
    await db.exec(`
      update public.products set name='新庫存名稱' where id=1;
      update public.products set name='舊制新名稱' where id=2;
      update public.claim_form_products set display_name='過期草稿' where form_id=1 and product_id=1;
      insert into public.claim_form_products values (3,1,'另一份名稱',500,null);
    `);
    assert.deepEqual(
      (await listings()).map((row) => row.display_name),
      ["新庫存名稱", "新庫存名稱", "新庫存名稱", "舊制新名稱"],
    );
    assert.equal(
      (
        await db.query<{ product_name: string }>(
          "select product_name from public.claim_submission_items",
        )
      ).rows[0].product_name,
      "下單當時名稱",
    );
    // Simulate a downstream listing write failure: the product edit must fail too.
    await db.exec(
      "alter table public.claim_form_products add constraint reject_name check (display_name <> '失敗名稱')",
    );
    await assert.rejects(
      db.exec("update public.products set name='失敗名稱' where id=1"),
    );
    assert.equal(
      (
        await db.query<{ name: string }>(
          "select name from public.products where id=1",
        )
      ).rows[0].name,
      "新庫存名稱",
    );
    assert.equal((await listings())[0].display_name, "新庫存名稱");
    assert.deepEqual(
      (
        await db.query<{ prosecdef: boolean }>(
          "select prosecdef from pg_proc where proname in ('enforce_preorder_listing_name','sync_preorder_listing_names')",
        )
      ).rows.map((row) => row.prosecdef),
      [false, false],
    );
  } finally {
    await db.close();
  }
});
