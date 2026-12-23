import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { PGlite } from "@electric-sql/pglite";

const migration = (name: string) =>
  readFileSync("supabase/migrations/" + name + ".sql", "utf8");
const admin = "11111111-1111-4111-8111-111111111111";
const staff = "22222222-2222-4222-8222-222222222222";
const banned = "33333333-3333-4333-8333-333333333333";

test("隔離 SQL 驗證移出、角色重驗、既有及新增停權、解禁後手動恢復", async () => {
  const db = new PGlite();
  try {
    await db.exec(`
      create role authenticated;
      create role anon;
      create schema private;
      create schema auth;
      create function auth.uid() returns uuid language sql stable as
        $$ select nullif(current_setting('request.jwt.claim.sub',true),'')::uuid $$;
      create function auth.jwt() returns jsonb language sql stable as
        $$ select nullif(current_setting('request.jwt.claims',true),'')::jsonb $$;
      create table auth.users(id uuid primary key, banned_until timestamptz);
      create type public.user_role as enum ('staff','admin');
      create table profiles(id uuid primary key, role user_role, inventory_owner_id uuid, created_at timestamptz default now());
      create table inventory_databases(id uuid primary key, name text, created_by uuid, qr_destination_url text, updated_at timestamptz);
      create table inventory_database_members(inventory_id uuid, user_id uuid primary key, is_owner boolean);
      create function poster_search_allowed(target uuid) returns void language sql as $$select null::void$$;
      insert into auth.users values ('${admin}',null), ('${staff}',null), ('${banned}',now()+interval '1 day');
      insert into profiles(id, role, inventory_owner_id) values
        ('${admin}','admin','${admin}'), ('${staff}','staff','${admin}'), ('${banned}','staff','${admin}');
      insert into inventory_databases(id,name) values ('${admin}','A'), ('${staff}','B');
      insert into inventory_database_members select inventory_owner_id,id,true from profiles;
      grant usage on schema private,auth to authenticated;
      grant select,insert,update,delete on all tables in schema public to authenticated;
    `);
    await db.exec(
      migration("20260903001511_harden_rls_and_rpc_privileges").match(
        /create or replace function public.my_role\(\)[^]*?\$\$;/,
      )![0],
    );
    await db.exec(migration("20261222130000_add_disabled_user_role"));
    await db.exec(
      migration("20261222130100_disable_removed_and_banned_accounts"),
    );
    await db.exec(
      migration("20261221032357_inventory_assistant").match(
        /create function private.rag_allowed[^]*?\$\$;/,
      )![0],
    );
    await db.exec(migration("20261222150000_assistant_access_checks_role"));
    await db.exec(
      migration("20261223000308_guard_banned_profile_reactivation"),
    );
    for (const table of ["products", "orders", "customers", "settlements"]) {
      await db.exec(`
        create table ${table}(owner_id uuid);
        insert into ${table} values ('${admin}');
        alter table ${table} enable row level security;
        create policy fixture on ${table} for select using (owner_id = private.current_inventory_owner_id());
        grant select on ${table} to authenticated;
      `);
    }
    await db.exec(
      readFileSync("supabase/tests/inventory_member_removal.test.sql", "utf8"),
    );
    const login = (id: string) =>
      db.exec(`set role authenticated; set request.jwt.claim.sub = '${id}'`);
    const check = (role: string) =>
      db.exec(`select poster_search_allowed('${admin}','${role}')`);
    await login(banned);
    await assert.rejects(check("staff"), { code: "42501" });
    await login(staff);
    await check("staff");
    await db.exec(`select poster_search_allowed('${admin}')`);
    await assert.rejects(check("admin"), { code: "42501" });
    await assert.rejects(db.exec(`select poster_search_allowed('${staff}')`), {
      code: "42501",
    });
    await db.exec(
      `reset role; update auth.users set banned_until=now()+interval '1 day' where id='${staff}'`,
    );
    await login(admin);
    const restore = () =>
      db.exec(
        `select update_inventory_database_access('${admin}','A',array['${admin}','${staff}']::uuid[])`,
      );
    await assert.rejects(restore(), { code: "42501" });
    assert.equal(
      (
        await db.query(
          `select 1 from inventory_database_members where user_id='${staff}'`,
        )
      ).rows.length,
      0,
    );
    await db.exec(
      `reset role; update auth.users set banned_until=null where id='${staff}'`,
    );
    await login(staff);
    await assert.rejects(check("staff"), { code: "42501" });
    await login(admin);
    await restore();
    await login(staff);
    await check("staff");
    await db.exec("reset role; set role anon");
    await assert.rejects(check("staff"), { code: "42501" });
  } finally {
    await db.close();
  }
});
