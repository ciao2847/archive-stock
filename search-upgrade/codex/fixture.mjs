import { readFile } from "node:fs/promises";
import { PGlite } from "@electric-sql/pglite";
import { vector } from "@electric-sql/pglite/vector";
import sample from "../sample.json" with { type: "json" };
import { queryPosters } from "./query.ts";

export const A = "00000000-0000-4000-8000-000000000001",
  B = A.slice(0, -1) + "2";
const sqlFile = (name) =>
  readFile(
    new URL("../../supabase/migrations/" + name, import.meta.url),
    "utf8",
  );
// The QA suite (qa/cases.json) was written when search covered posters only, and its
// counts assume non-poster X01 is excluded. Search now covers every category, so the
// sample's non-poster rows load only when a test asks for them (nonPosters: true).
export async function fixture({ scope = "A", verified = true, nonPosters = false } = {}) {
  const db = new PGlite({ extensions: { vector } });
  try {
    await db.exec(`
 create role anon;
 create role authenticated;
 create role service_role;
 create schema auth;
 create schema private;
 create function auth.uid() returns uuid language sql stable as $$select '00000000-0000-4000-8000-000000000003'::uuid$$;
 create function auth.jwt() returns jsonb language sql stable as $$select jsonb_build_object('is_anonymous',current_setting('test.anonymous',true)='yes')$$;
 create function public.my_role() returns text language sql stable as $$select coalesce(current_setting('test.role',true),'staff')$$;
 create function private.current_inventory_owner_id() returns uuid language sql stable as $$select '${scope === "A" ? A : B}'::uuid$$;
 create table inventory_databases(id uuid primary key);
 insert into inventory_databases values ('${A}'),('${B}');
 create table inventory_database_members as select private.current_inventory_owner_id() inventory_id,auth.uid() user_id;
 create table works(id uuid primary key default gen_random_uuid(),code text,title_zh text not null,title_en text,title_ja text,title_ko text);
 alter table works enable row level security;
 create policy work_read on works for select to authenticated using(public.my_role() in ('admin','staff'));
 create table products(id uuid primary key default gen_random_uuid(),owner_id uuid not null,work_id uuid references works,
 name text,style_name text,country text,poster_size text,poster_crafts text[],sku text,preorder_item_name text,
 inventory_kind text default 'standard',stock integer not null,category text,merged_into_product_id uuid,
 cost numeric,notes text, image_paths text[], fixture_official boolean default false);
 create table fanmade_details(product_id uuid primary key references products,owner_id uuid);
 create table product_location_stocks(product_id uuid references products,location text,quantity integer);
 create table reservations(product_id uuid references products,quantity integer);
 alter table products enable row level security;
 alter table fanmade_details enable row level security;
 create policy product_read on products for select to authenticated using(owner_id=private.current_inventory_owner_id() or public.my_role()='admin');
 create policy detail_read on fanmade_details for select to authenticated using(owner_id=private.current_inventory_owner_id() or public.my_role()='admin');
 grant usage on schema private,auth to authenticated;
 grant select on products,fanmade_details,inventory_databases,inventory_database_members,works to authenticated;
 `);
    await db.exec(await sqlFile("20261221032357_inventory_assistant.sql"));
    await db.exec(await sqlFile("20261221153123_poster_inventory_search.sql"));
    await db.exec(await sqlFile("20261222002202_poster_work_genres.sql"));
    await db.exec(await sqlFile("20261222104152_inventory_search_all_categories.sql"));
    // Only this in-memory database has a fixture_official flag.
    if (verified)
      await db.exec(
        "create or replace view private.verified_official_posters with (security_invoker=true) as select owner_id,id from products where fixture_official",
      );
    const ids = Object.fromEntries(
      sample.products.map((p) => [p.id, crypto.randomUUID()]),
    );
    for (const p of sample.products) {
      if (p.category !== "海報" && !nonPosters) continue;
      const owner = p.scope === "A" ? A : B;
      await db.query(
        `insert into products(id,owner_id,name,style_name,country,poster_size,poster_crafts,sku,preorder_item_name,inventory_kind,stock,category,merged_into_product_id,cost,notes,image_paths,fixture_official)
 values($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,$12,$13,$14,$15,$16,$17)`,
        [
          ids[p.id],
          owner,
          p.name,
          p.style_name,
          p.country,
          p.poster_size,
          p.poster_crafts,
          p.sku,
          p.preorder_item_name,
          p.inventory_kind ?? "standard",
          p.stock,
          p.category,
          ids[p.merged_into_product_id],
          p.cost,
          p.notes,
          p.imageKey ? [p.imageKey + ".jpg"] : null,
          p.originEvidence === "official",
        ].map((x) => x ?? null),
      );
      if (p.hasFanmadeDetails)
        await db.query("insert into fanmade_details values($1,$2)", [
          ids[p.id],
          owner,
        ]);
      if (p.reserved)
        await db.query("insert into reservations values($1,$2)", [
          ids[p.id],
          p.reserved,
        ]);
    }
    await db.query(
      "insert into product_location_stocks values($1,'L1',3),($1,'L2',2)",
      [ids.F01],
    );
    await db.exec("set role authenticated");
    const lookup = async ({ target, filters, keywords, intent }) => {
      const { rows } = await db.query(
        "select public.search_poster_inventory($1,$2::jsonb,$3::text[],$4) as result",
        [target, JSON.stringify(filters), keywords, intent],
      );
      return rows[0].result;
    };
    return {
      db,
      ids,
      lookup,
      run: (query, target = scope === "A" ? A : B) =>
        queryPosters(target, query, lookup),
    };
  } catch (error) {
    await db.close();
    throw error;
  }
}
