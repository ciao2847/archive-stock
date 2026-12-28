begin;

-- Removing a claim deletes its fulfillment order. An additional packing order
-- stays as its own paid/packed record; only the link to the removed parent is
-- cleared, so the parent no longer blocks claim deletion.
alter table private.packing_addon_orders alter column parent_order_id drop not null;

do $$
declare v_name text;
begin
  for v_name in
    select c.conname from pg_constraint c
    join pg_attribute a on a.attrelid = c.conrelid and a.attnum = any(c.conkey)
    where c.conrelid = 'private.packing_addon_orders'::regclass
      and c.contype = 'f' and a.attname = 'parent_order_id'
  loop
    execute format('alter table private.packing_addon_orders drop constraint %I', v_name);
  end loop;
end $$;

alter table private.packing_addon_orders
  add constraint packing_addon_orders_parent_order_id_fkey
  foreign key (parent_order_id) references public.orders(id) on delete set null;

commit;
