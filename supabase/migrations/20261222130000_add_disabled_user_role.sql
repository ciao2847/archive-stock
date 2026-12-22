-- A removed or banned account keeps its profile for history, but must match
-- no role check. A real value (not NULL) is required: several plpgsql guards are
-- written as `if v_role not in ('admin','staff') then raise`, which a NULL role
-- would silently skip.
--
-- Postgres cannot use a new enum value in the transaction that adds it, so the
-- functions that set it live in the next migration.
alter type public.user_role add value if not exists 'disabled';
