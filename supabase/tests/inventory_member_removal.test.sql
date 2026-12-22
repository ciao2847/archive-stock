-- Removing a member, adding them back, and banning them. Run against staging
-- after 20261222130000 and 20261222130100; everything is rolled back.
begin;

create temp table removal_ctx as
select
  m.inventory_id,
  m.user_id staff_id,
  d.name,
  (
    select array_agg(o.user_id)
    from public.inventory_database_members o
    where o.inventory_id = m.inventory_id and o.user_id <> m.user_id
  ) keep_ids,
  (
    select id from public.profiles
    where role = 'admin'
    order by created_at, id
    limit 1
  ) admin_id
from public.inventory_database_members m
join public.profiles p on p.id = m.user_id and p.role = 'staff'
join public.inventory_databases d on d.id = m.inventory_id
where exists (
  select 1 from public.inventory_database_members o
  where o.inventory_id = m.inventory_id and o.user_id <> m.user_id
)
limit 1;

do $$ begin
  if not exists (select 1 from removal_ctx where admin_id is not null) then
    raise exception 'Requires an admin and an inventory with a staff member and another owner';
  end if;
end $$;
grant select on removal_ctx to authenticated;

-- 1. The admin removes the staff member.
set local role authenticated;
select set_config('request.jwt.claim.sub', (select admin_id::text from removal_ctx), true);
select set_config('request.jwt.claims',
  jsonb_build_object('sub', (select admin_id from removal_ctx), 'role', 'authenticated')::text, true);
select public.update_inventory_database_access(c.inventory_id, c.name, c.keep_ids)
from removal_ctx c;

-- 2. With the JWT they still hold, the removed member matches nothing.
select set_config('request.jwt.claim.sub', (select staff_id::text from removal_ctx), true);
select set_config('request.jwt.claims',
  jsonb_build_object('sub', (select staff_id from removal_ctx), 'role', 'authenticated')::text, true);
do $$
declare c record;
begin
  select * into c from removal_ctx;
  if public.my_role() is distinct from 'disabled' then
    raise exception 'Removed member keeps a role: %', public.my_role();
  end if;
  if private.current_inventory_owner_id() is distinct from '00000000-0000-0000-0000-000000000000' then
    raise exception 'Removed member keeps an inventory';
  end if;
  if exists (select 1 from public.products where owner_id = c.inventory_id)
    or exists (select 1 from public.orders where owner_id = c.inventory_id)
    or exists (select 1 from public.customers where owner_id = c.inventory_id)
    or exists (select 1 from public.settlements where owner_id = c.inventory_id) then
    raise exception 'Removed member still reads the inventory';
  end if;
  if private.rag_allowed(c.inventory_id) then
    raise exception 'Removed member still passes the assistant check';
  end if;
end $$;

-- 3. Adding them back restores staff; the other owners are untouched.
select set_config('request.jwt.claim.sub', (select admin_id::text from removal_ctx), true);
select set_config('request.jwt.claims',
  jsonb_build_object('sub', (select admin_id from removal_ctx), 'role', 'authenticated')::text, true);
select public.update_inventory_database_access(c.inventory_id, c.name, c.keep_ids || c.staff_id)
from removal_ctx c;
reset role;

do $$
declare c record;
begin
  select * into c from removal_ctx;
  if not exists (
    select 1 from public.profiles
    where id = c.staff_id and role = 'staff' and inventory_owner_id = c.inventory_id
  ) then
    raise exception 'Re-added member was not restored';
  end if;
  if exists (
    select 1 from public.profiles
    where id = any(c.keep_ids) and (inventory_owner_id <> c.inventory_id or role = 'disabled')
  ) then
    raise exception 'Remaining owners were changed';
  end if;
end $$;

-- 4. A dashboard ban disables the account and drops its membership.
update auth.users
set banned_until = now() + interval '1 day'
where id = (select staff_id from removal_ctx);

do $$
declare c record;
begin
  select * into c from removal_ctx;
  if not exists (select 1 from public.profiles where id = c.staff_id and role = 'disabled')
    or exists (select 1 from public.inventory_database_members where user_id = c.staff_id) then
    raise exception 'Ban did not disable the account';
  end if;
end $$;

rollback;
