begin;

-- A membership edit can restore disabled -> staff. Reject it atomically
-- while the dashboard ban is active, even if the JWT has not expired.
-- Safe to run again: replaces the function and the trigger.
create or replace function private.guard_banned_profile_reactivation()
returns trigger
language plpgsql security definer
set search_path = ''
as $$
begin
  if exists (select 1 from auth.users where id = new.id and banned_until > now()) then
    raise insufficient_privilege using message = 'Account suspended';
  end if;
  return new;
end;
$$;
revoke all on function private.guard_banned_profile_reactivation() from public, anon, authenticated;

drop trigger if exists guard_banned_profile_reactivation on public.profiles;
create trigger guard_banned_profile_reactivation
before insert or update of role on public.profiles
for each row when (new.role <> 'disabled'::public.user_role)
execute function private.guard_banned_profile_reactivation();

-- Include active bans that predate installation of the auth.users trigger.
delete from public.inventory_database_members m using auth.users u
where m.user_id = u.id and u.banned_until > now();

update public.profiles p
set role = 'disabled', inventory_owner_id = p.id
from auth.users u
where p.id = u.id and u.banned_until > now()
  and (p.role <> 'disabled' or p.inventory_owner_id is distinct from p.id);

commit;
