import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import { readFile } from "node:fs/promises";
export const A = "00000000-0000-4000-8000-000000000001",
  B = A.slice(0, -1) + "2";
export async function fixture(scope = "A") {
  const db = new PGlite({ extensions: { vector } });
  await db.exec(`
    create role anon;
    create role authenticated;
    create schema private;
    create schema auth;
    create function auth.uid() returns uuid language sql as $$select '00000000-0000-4000-8000-000000000003'::uuid$$;
    create function auth.jwt() returns jsonb language sql as $$select '{}'::jsonb$$;
    create function public.my_role() returns text language sql as $$select 'staff'$$;
    create function private.current_inventory_owner_id() returns uuid language sql as $$select '${scope === "A" ? A : B}'::uuid$$;
    create table inventory_databases(id uuid primary key);
    insert into inventory_databases values ('${A}'),('${B}');
    create table inventory_database_members as select private.current_inventory_owner_id() inventory_id,auth.uid() user_id;
    create table products(id text primary key,owner_id uuid,name text,sku text,preorder_item_name text,
      style_name text,country text,poster_crafts text[],poster_size text,merged_into_product_id text,category text);
    alter table products enable row level security;
    create policy products_read on products for select to authenticated using(owner_id=private.current_inventory_owner_id());
    grant usage on schema auth,private to authenticated;
    grant select on products,inventory_database_members,inventory_databases to authenticated;
  `);
  await db.exec(
    await readFile(
      new URL(
        "../../supabase/migrations/20261221032357_inventory_assistant.sql",
        import.meta.url,
      ),
      "utf8",
    ),
  );
  const sample = JSON.parse(
    await readFile(new URL("../sample.json", import.meta.url)),
  );
  for (const p of sample.products)
    await db.query(
      "insert into products values($1,$2,$3,$4,$5,$6,$7,$8,$9,null,$10)",
      [
        p.id,
        p.scope === "A" ? A : B,
        p.name,
        p.sku ?? null,
        p.preorder_item_name ?? null,
        p.style_name,
        p.country,
        p.poster_crafts,
        p.poster_size ?? null,
        p.category,
      ],
    );
  return db;
}
