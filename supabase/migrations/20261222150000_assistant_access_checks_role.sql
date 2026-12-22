begin;

-- The assistant checks access once, after it has read the answer, and also
-- confirms the role has not changed since the request was authorized
-- (expected_role is what the API read from profiles). NULL skips that part, so
-- callers that pass only target keep working.
--
-- The old one-argument version must go in this migration: with both present, a
-- call passing only target matches both and PostgREST answers PGRST203, which
-- would break product search.
drop function if exists public.poster_search_allowed(uuid);

create function public.poster_search_allowed(
  target uuid,
  expected_role public.user_role default null
)
returns void
language plpgsql
stable
security invoker
set search_path = ''
as $$
declare
  v_role public.user_role := public.my_role();
begin
  if private.rag_allowed(target) is not true
     or coalesce(v_role::text, '') not in ('staff', 'admin')
     or (expected_role is not null and v_role is distinct from expected_role) then
    raise insufficient_privilege using message = 'Inventory access denied';
  end if;
end;
$$;

revoke all on function public.poster_search_allowed(uuid, public.user_role)
  from public, anon;
grant execute on function public.poster_search_allowed(uuid, public.user_role)
  to authenticated;

notify pgrst, 'reload schema';

commit;
