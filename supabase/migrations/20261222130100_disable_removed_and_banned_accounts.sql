begin;

-- A disabled account owns nothing. Never NULL: plpgsql guards such as
-- `if v_role <> 'admin' and p_owner_id <> v_inventory_owner_id then raise`
-- would let a NULL through. No profile or inventory has this id.
create or replace function private.current_inventory_owner_id()
returns uuid
language sql
stable
security definer
set search_path = ''
as $$
  select case
    when p.role = 'disabled' then '00000000-0000-0000-0000-000000000000'::uuid
    else p.inventory_owner_id
  end
  from public.profiles p
  where p.id = (select auth.uid())
$$;

-- The only check that reads the profile's inventory binding directly.
create or replace function private.can_manage_bundle_inventory(
  p_inventory_id uuid
)
returns boolean
language sql
stable
security definer
set search_path = ''
as $$
  select (select auth.uid()) is not null
    and exists (
      select 1
      from public.profiles profile
      where profile.id = (select auth.uid())
        and (
          profile.role = 'admin'
          or (
            profile.role = 'staff'
            and profile.inventory_owner_id = p_inventory_id
          )
        )
    )
$$;

create or replace function public.update_inventory_database_access(
  p_inventory_id uuid,
  p_name text,
  p_owner_ids uuid[],
  p_qr_destination_url text default null
)
returns uuid
language plpgsql
security invoker
set search_path = ''
as $$
declare
  v_qr_destination_url text := nullif(btrim(p_qr_destination_url), '');
  v_removed uuid[];
begin
  if (select public.my_role()) is distinct from 'admin'::public.user_role then
    raise exception 'admin access required';
  end if;
  if nullif(btrim(p_name), '') is null or char_length(btrim(p_name)) > 80 then
    raise exception 'invalid inventory database name';
  end if;
  if coalesce(array_length(p_owner_ids, 1), 0) < 1 then
    raise exception 'at least one owner is required';
  end if;
  if p_qr_destination_url is not null
    and v_qr_destination_url is not null
    and (
      char_length(v_qr_destination_url) > 2048
      or v_qr_destination_url !~ '^https://[^[:space:]]+$'
    )
  then
    raise exception 'invalid QR destination URL';
  end if;
  if exists (
    select 1
    from unnest(p_owner_ids) requested_id
    where not exists (
      select 1
      from public.profiles profile
      where profile.id = requested_id
    )
  ) then
    raise exception 'inventory owner not found';
  end if;

  if p_inventory_id is null then
    insert into public.inventory_databases(
      name,
      created_by,
      qr_destination_url
    )
    values (
      btrim(p_name),
      (select auth.uid()),
      v_qr_destination_url
    )
    returning id into p_inventory_id;
  else
    update public.inventory_databases
    set
      name = btrim(p_name),
      qr_destination_url = case
        when p_qr_destination_url is null then qr_destination_url
        else v_qr_destination_url
      end,
      updated_at = now()
    where id = p_inventory_id;
    if not found then
      raise exception 'inventory database not found';
    end if;
  end if;

  -- Remove first, then release. The old order reset profiles before deleting
  -- memberships, so a removed member still had one and was never reset.
  with removed as (
    delete from public.inventory_database_members
    where inventory_id = p_inventory_id
      and user_id <> all(p_owner_ids)
    returning user_id
  )
  select coalesce(array_agg(user_id), '{}') into v_removed from removed;

  insert into public.inventory_database_members(inventory_id, user_id, is_owner)
  select p_inventory_id, requested_id, true
  from unnest(p_owner_ids) requested_id
  on conflict (user_id) do update set
    inventory_id = excluded.inventory_id,
    is_owner = true;

  -- Whoever still points here without any membership loses the inventory. A
  -- non-admin also loses the role, so a JWT they still hold matches nothing in
  -- RLS. Resetting the binding alone is not enough: the two original
  -- inventories share their owner's profile id.
  update public.profiles profile
  set
    inventory_owner_id = profile.id,
    role = case
      when profile.role = 'admin' then profile.role
      else 'disabled'::public.user_role
    end
  where (profile.id = any(v_removed) or profile.inventory_owner_id = p_inventory_id)
    and not exists (
      select 1
      from public.inventory_database_members membership
      where membership.user_id = profile.id
    );

  -- Only this inventory's owners need repointing. Adding a disabled account
  -- back is how an admin re-enables it.
  update public.profiles profile
  set
    inventory_owner_id = p_inventory_id,
    role = case
      when profile.role = 'disabled' then 'staff'::public.user_role
      else profile.role
    end
  where profile.id = any(p_owner_ids)
    and (
      profile.inventory_owner_id is distinct from p_inventory_id
      or profile.role = 'disabled'
    );

  return p_inventory_id;
end;
$$;

-- A ban set in the Supabase dashboard (auth.users.banned_until) disables the
-- profile at once; the existing JWT stays valid until it expires, but RLS no
-- longer matches it. Lifting a ban does not restore access: an admin adds the
-- account back to an inventory, which makes it staff again.
create or replace function private.disable_banned_profile()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if new.banned_until is not null and new.banned_until > now() then
    delete from public.inventory_database_members
    where user_id = new.id;
    update public.profiles
    set inventory_owner_id = id, role = 'disabled'::public.user_role
    where id = new.id;
  end if;
  return new;
end;
$$;

revoke all on function private.disable_banned_profile()
  from public, anon, authenticated;

drop trigger if exists disable_banned_profile on auth.users;
create trigger disable_banned_profile
after update of banned_until on auth.users
for each row
when (new.banned_until is distinct from old.banned_until)
execute function private.disable_banned_profile();

commit;
