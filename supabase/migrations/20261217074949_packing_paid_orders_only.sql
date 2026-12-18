begin;

-- Only fully paid orders may enter or complete the packing workflow.
-- Existing auth checks and function privileges are preserved.

CREATE OR REPLACE FUNCTION public.complete_order_packing(p_order_id uuid)
 RETURNS boolean
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role;
  v_inventory_owner_id uuid;
  v_order public.orders%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  select public.my_role() into v_role;
  select private.current_inventory_owner_id() into v_inventory_owner_id;
  select * into v_order
  from public.orders o
  where o.id = p_order_id
    and (o.owner_id = v_inventory_owner_id or v_role = 'admin')
  for update;
  if not found then raise exception 'order not found'; end if;
  if v_order.status in ('packed', 'shipped', 'cancelled') then return false; end if;
  if v_order.payment_status is distinct from 'paid' then raise exception 'packing requires fully paid orders'; end if;
  if not exists (select 1 from public.order_items where order_id = p_order_id) then
    raise exception 'order has no items';
  end if;
  if exists (
    select 1 from public.order_items
    where order_id = p_order_id and packed_quantity + scanned_quantity < quantity
  ) then
    raise exception 'not all items have been scanned';
  end if;

  perform 1
  from public.products p
  where p.id in (select product_id from public.order_items where order_id = p_order_id)
  order by p.id
  for update;
  if exists (
    select 1
    from public.products p
    join (
      select product_id, sum(scanned_quantity) as quantity
      from public.order_items
      where order_id = p_order_id
      group by product_id
    ) quantities on quantities.product_id = p.id
    where p.stock < quantities.quantity
  ) then raise exception 'insufficient stock'; end if;

  update public.products p
  set stock = p.stock - quantities.quantity,
      status = case
        when p.stock - quantities.quantity = 0
          then 'packed'::public.product_status
        when exists (
          select 1
          from public.order_items oi
          join public.orders o on o.id = oi.order_id
          where oi.product_id = p.id
            and o.deleted_at is null
            and o.status in ('pending', 'packing')
            and oi.packed_quantity + oi.scanned_quantity < oi.quantity
        ) then 'reserved'::public.product_status
        else 'in_stock'::public.product_status
      end,
      updated_at = now()
  from (
    select product_id, sum(scanned_quantity) as quantity
    from public.order_items
    where order_id = p_order_id
    group by product_id
  ) quantities
  where p.id = quantities.product_id;
  update public.order_items
  set packed_quantity = packed_quantity + scanned_quantity, scanned_quantity = 0
  where order_id = p_order_id;
  update public.orders
  set status = 'packed', packed_at = now(), packed_by = (select auth.uid()), updated_at = now()
  where id = p_order_id;
  return true;
end;
$function$;

CREATE OR REPLACE FUNCTION public.complete_packing_package(p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role;
  v_inventory_owner_id uuid;
  v_package public.packing_packages%rowtype;
  v_scanned_count integer;
  v_order_count integer;
  v_packed_order_count integer;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  select public.my_role() into v_role;
  if v_role not in ('admin', 'staff') then raise exception 'employee access required'; end if;
  select private.current_inventory_owner_id() into v_inventory_owner_id;
  select * into v_package
  from public.packing_packages pp
  where pp.id = p_package_id
    and (pp.owner_id = v_inventory_owner_id or v_role = 'admin')
  for update;
  if not found then raise exception 'packing package not found'; end if;
  if v_package.status in ('packed', 'shipped', 'cancelled') then
    return jsonb_build_object(
      'completed', false,
      'packageNo', v_package.package_no,
      'itemCount', 0,
      'orderCount', 0,
      'fullyPackedOrderCount', 0
    );
  end if;

  select coalesce(sum(ppi.quantity), 0), count(distinct ppi.order_id)
  into v_scanned_count, v_order_count
  from public.packing_package_items ppi
  where ppi.package_id = v_package.id;
  if v_scanned_count = 0 then raise exception 'package has no scanned items'; end if;

  -- Hold each source order until commit so a concurrent payment correction
  -- cannot pass the check and then make this an unpaid shipment.
  perform 1 from public.orders o
  where o.id in (select ppi.order_id from public.packing_package_items ppi where ppi.package_id = v_package.id)
  order by o.id for update;
  if exists (
    select 1 from public.packing_package_items ppi
    join public.orders o on o.id = ppi.order_id
    where ppi.package_id = v_package.id
      and (o.payment_status is distinct from 'paid' or o.deleted_at is not null or o.status not in ('pending', 'packing'))
  ) then raise exception 'packing requires fully paid orders'; end if;

  if exists (
    select 1
    from public.packing_package_items ppi
    join public.order_items oi on oi.id = ppi.order_item_id
    where ppi.package_id = v_package.id
      and (
        oi.scanned_quantity < ppi.quantity
        or oi.packed_quantity + ppi.quantity > oi.quantity
      )
  ) then
    raise exception 'packing progress changed, please refresh';
  end if;

  -- Lock products in a deterministic order before checking and decrementing
  -- stock, preventing two staff members from shipping the same unit.
  perform 1
  from public.products p
  where p.id in (
    select ppi.product_id
    from public.packing_package_items ppi
    where ppi.package_id = v_package.id
  )
  order by p.id
  for update;

  if exists (
    select 1
    from public.products p
    join (
      select ppi.product_id, sum(ppi.quantity) as quantity
      from public.packing_package_items ppi
      where ppi.package_id = v_package.id
      group by ppi.product_id
    ) quantities on quantities.product_id = p.id
    where p.stock < quantities.quantity
  ) then
    raise exception 'insufficient stock';
  end if;

  update public.order_items oi
  set packed_quantity = oi.packed_quantity + ppi.quantity,
      scanned_quantity = oi.scanned_quantity - ppi.quantity
  from public.packing_package_items ppi
  where ppi.package_id = v_package.id
    and oi.id = ppi.order_item_id;

  update public.products p
  set stock = p.stock - quantities.quantity,
      status = case
        when p.stock - quantities.quantity = 0
          then 'packed'::public.product_status
        when exists (
          select 1
          from public.order_items oi
          join public.orders o on o.id = oi.order_id
          where oi.product_id = p.id
            and o.deleted_at is null
            and o.status in ('pending', 'packing')
            and oi.packed_quantity < oi.quantity
        ) then 'reserved'::public.product_status
        else 'in_stock'::public.product_status
      end,
      updated_at = now()
  from (
    select ppi.product_id, sum(ppi.quantity) as quantity
    from public.packing_package_items ppi
    where ppi.package_id = v_package.id
    group by ppi.product_id
  ) quantities
  where p.id = quantities.product_id;

  update public.orders o
  set status = case
      when not exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id and oi.packed_quantity < oi.quantity
      ) then 'packed'::public.order_status
      when exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id
          and (oi.packed_quantity > 0 or oi.scanned_quantity > 0)
      ) then 'packing'::public.order_status
      else 'pending'::public.order_status
    end,
    packed_at = case
      when not exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id and oi.packed_quantity < oi.quantity
      ) then coalesce(o.packed_at, now())
      else o.packed_at
    end,
    packed_by = case
      when not exists (
        select 1 from public.order_items oi
        where oi.order_id = o.id and oi.packed_quantity < oi.quantity
      ) then (select auth.uid())
      else o.packed_by
    end,
    updated_at = now()
  where o.id in (
    select ppi.order_id
    from public.packing_package_items ppi
    where ppi.package_id = v_package.id
  );

  select count(*) into v_packed_order_count
  from public.packing_package_items ppi
  join public.orders o on o.id = ppi.order_id
  where ppi.package_id = v_package.id and o.status = 'packed';

  update public.packing_packages
  set status = 'packed', packed_by = (select auth.uid()), packed_at = now(), updated_at = now()
  where id = v_package.id;

  return jsonb_build_object(
    'completed', true,
    'packageNo', v_package.package_no,
    'itemCount', v_scanned_count,
    'orderCount', v_order_count,
    'fullyPackedOrderCount', v_packed_order_count
  );
end;
$function$;

CREATE OR REPLACE FUNCTION public.consume_product_for_package(p_package_id uuid, p_product_id uuid, p_scan_method text, p_label_id uuid DEFAULT NULL::uuid)
 RETURNS TABLE(valid boolean, reason text, product_id uuid, sku text, order_id uuid, order_no text, order_item_id uuid)
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role;
  v_inventory_owner_id uuid;
  v_package public.packing_packages%rowtype;
  v_product public.products%rowtype;
  v_item public.order_items%rowtype;
  v_order_no text;
  v_label public.product_qr_labels%rowtype;
begin
  if (select auth.uid()) is null then raise exception 'authentication required'; end if;
  select public.my_role() into v_role;
  if v_role not in ('admin', 'staff') then raise exception 'employee access required'; end if;
  select private.current_inventory_owner_id() into v_inventory_owner_id;

  select * into v_package
  from public.packing_packages pp
  where pp.id = p_package_id
    and (pp.owner_id = v_inventory_owner_id or v_role = 'admin')
  for update;
  if not found then
    return query select false, 'package_not_found', p_product_id, null::text,
      null::uuid, null::text, null::uuid;
    return;
  end if;
  if v_package.status <> 'packing' then
    return query select false, 'package_closed', p_product_id, null::text,
      null::uuid, null::text, null::uuid;
    return;
  end if;
  if p_scan_method not in ('qr', 'manual_sku') then
    raise exception 'invalid scan method';
  end if;

  select * into v_product
  from public.products p
  where p.id = p_product_id;
  if not found then
    return query select false, 'invalid_sku', p_product_id, null::text,
      null::uuid, null::text, null::uuid;
    return;
  end if;

  select oi.*
  into v_item
  from public.order_items oi
  join public.orders o on o.id = oi.order_id
  join public.customers c on c.id = o.customer_id
  where o.owner_id = v_package.owner_id
    and o.deleted_at is null
    and o.status in ('pending', 'packing')
    and o.payment_status = 'paid'
    and public.customer_identity_key(c.name, c.nickname, c.contact) = v_package.customer_key
    and oi.product_id = p_product_id
    and oi.packed_quantity + oi.scanned_quantity < oi.quantity
  order by o.created_at, o.id, oi.id
  limit 1
  for update of oi, o skip locked;
  if not found then
    return query select false, 'no_customer_item', v_product.id, v_product.sku,
      null::uuid, null::text, null::uuid;
    return;
  end if;
  select o.order_no into v_order_no
  from public.orders o
  where o.id = v_item.order_id;

  if p_label_id is null then
    select * into v_label
    from public.product_qr_labels q
    where q.product_id = p_product_id and q.status = 'active'
    order by q.created_at, q.id
    limit 1
    for update skip locked;
  else
    select * into v_label
    from public.product_qr_labels q
    where q.id = p_label_id
    for update;
    if not found or v_label.product_id <> p_product_id or v_label.status <> 'active' then
      return query select false, 'token_used', v_product.id, v_product.sku,
        v_item.order_id, v_order_no, v_item.id;
      return;
    end if;
  end if;
  if not found then
    return query select false, 'no_active_label', v_product.id, v_product.sku,
      v_item.order_id, v_order_no, v_item.id;
    return;
  end if;

  update public.product_qr_labels
  set status = 'used',
      used_order_id = v_item.order_id,
      used_by = (select auth.uid()),
      used_at = now()
  where id = v_label.id;

  update public.order_items
  set scanned_quantity = scanned_quantity + 1
  where id = v_item.id;

  insert into public.packing_package_items(
    package_id, order_id, order_item_id, product_id, quantity
  ) values (
    v_package.id, v_item.order_id, v_item.id, p_product_id, 1
  )
  on conflict on constraint packing_package_items_package_id_order_item_id_key
  do update set quantity = public.packing_package_items.quantity + 1;

  insert into public.packing_scans(
    order_id, product_id, scanned_by, is_valid, scan_method,
    package_id, order_item_id
  ) values (
    v_item.order_id, p_product_id, (select auth.uid()), true, p_scan_method,
    v_package.id, v_item.id
  );

  return query select true, 'ok', v_product.id, v_product.sku,
    v_item.order_id, v_order_no, v_item.id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.consume_product_qr(p_token uuid, p_order_id uuid)
 RETURNS TABLE(valid boolean, reason text, product_id uuid, sku text)
 LANGUAGE plpgsql
 SET search_path TO 'public'
AS $function$
declare
  v_label public.product_qr_labels%rowtype;
  v_item public.order_items%rowtype;
begin
  if auth.uid() is null then raise exception 'authentication required'; end if;
  perform 1 from public.orders o where o.id = p_order_id and o.payment_status = 'paid'
    and o.deleted_at is null and o.status in ('pending','packing') for update;
  if not found then raise exception 'packing requires fully paid orders'; end if;
  select * into v_label from public.product_qr_labels where token = p_token for update;
  if not found then return query select false, 'invalid_token', null::uuid, null::text; return; end if;
  if v_label.status <> 'active' then return query select false, 'token_used', v_label.product_id, p.sku from public.products p where p.id=v_label.product_id; return; end if;
  select * into v_item from public.order_items where order_id=p_order_id and product_id=v_label.product_id for update;
  if not found or v_item.scanned_quantity >= v_item.quantity then
    insert into public.packing_scans(order_id,product_id,scanned_by,is_valid) values(p_order_id,v_label.product_id,auth.uid(),false);
    return query select false, 'wrong_order', v_label.product_id, p.sku from public.products p where p.id=v_label.product_id; return;
  end if;
  update public.product_qr_labels set status='used',used_order_id=p_order_id,used_by=auth.uid(),used_at=now() where id=v_label.id;
  update public.order_items set scanned_quantity=scanned_quantity+1 where id=v_item.id;
  insert into public.packing_scans(order_id,product_id,scanned_by,is_valid) values(p_order_id,v_label.product_id,auth.uid(),true);
  return query select true, 'ok', v_label.product_id, p.sku from public.products p where p.id=v_label.product_id;
end $function$;

CREATE OR REPLACE FUNCTION public.create_packing_package(p_owner_id uuid, p_customer_key text)
 RETURNS uuid
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_role public.user_role;
  v_inventory_owner_id uuid;
  v_customer_name text;
  v_package_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  select public.my_role() into v_role;
  if v_role not in ('admin', 'staff') then
    raise exception 'employee access required';
  end if;
  if p_owner_id is null or nullif(btrim(p_customer_key), '') is null then
    raise exception 'invalid packing customer';
  end if;
  select private.current_inventory_owner_id()
    into v_inventory_owner_id;
  if v_role <> 'admin' and p_owner_id <> v_inventory_owner_id then
    raise exception 'owner access required';
  end if;
  if not exists (select 1 from public.profiles where id = p_owner_id) then
    raise exception 'owner not found';
  end if;

  select pp.id
  into v_package_id
  from public.packing_packages pp
  where pp.owner_id = p_owner_id
    and pp.customer_key = btrim(p_customer_key)
    and pp.status = 'packing'
  order by pp.created_at desc, pp.id desc
  limit 1
  for update;

  select c.name
  into v_customer_name
  from public.orders o
  join public.customers c on c.id = o.customer_id
  join public.order_items oi on oi.order_id = o.id
  where o.owner_id = p_owner_id
    and o.deleted_at is null
    and o.status in ('pending', 'packing')
    and o.payment_status = 'paid'
    and public.customer_identity_key(c.name, c.nickname, c.contact) = btrim(p_customer_key)
    and oi.packed_quantity < oi.quantity
  order by o.created_at, o.id
  limit 1;
  if v_customer_name is null then
    raise exception 'customer has no pending items';
  end if;

  -- Resuming a package must also require a currently paid, unfinished order.
  if v_package_id is not null then return v_package_id; end if;

  insert into public.packing_packages(
    owner_id, customer_key, customer_name, created_by
  ) values (
    p_owner_id, btrim(p_customer_key), btrim(v_customer_name), (select auth.uid())
  ) returning id into v_package_id;

  -- Adopt scans made by an older order-only client so they can be completed
  -- in the same customer package instead of becoming stranded progress.
  insert into public.packing_package_items(
    package_id, order_id, order_item_id, product_id, quantity
  )
  select
    v_package_id, o.id, oi.id, oi.product_id, oi.scanned_quantity
  from public.orders o
  join public.customers c on c.id = o.customer_id
  join public.order_items oi on oi.order_id = o.id
  where o.owner_id = p_owner_id
    and o.deleted_at is null
    and o.status in ('pending', 'packing')
    and o.payment_status = 'paid'
    and public.customer_identity_key(c.name, c.nickname, c.contact) = btrim(p_customer_key)
    and oi.scanned_quantity > 0
  on conflict (package_id, order_item_id) do nothing;

  return v_package_id;
exception
  when unique_violation then
    select pp.id
    into v_package_id
    from public.packing_packages pp
    where pp.owner_id = p_owner_id
      and pp.customer_key = btrim(p_customer_key)
      and pp.status = 'packing'
    order by pp.created_at desc, pp.id desc
    limit 1;
    if v_package_id is null then raise; end if;
    return v_package_id;
end;
$function$;

CREATE OR REPLACE FUNCTION public.get_packing_package_progress(p_package_id uuid)
 RETURNS jsonb
 LANGUAGE plpgsql
 STABLE SECURITY DEFINER
 SET search_path TO ''
AS $function$
declare
  v_package public.packing_packages%rowtype;
  v_role public.user_role;
  v_inventory_owner_id uuid;
begin
  if (select auth.uid()) is null then
    raise exception 'authentication required';
  end if;
  select public.my_role() into v_role;
  select private.current_inventory_owner_id() into v_inventory_owner_id;
  select * into v_package
  from public.packing_packages pp
  where pp.id = p_package_id
    and (pp.owner_id = v_inventory_owner_id or v_role = 'admin');
  if not found then raise exception 'packing package not found'; end if;

  return jsonb_build_object(
    'id', v_package.id,
    'packageNo', v_package.package_no,
    'ownerId', v_package.owner_id,
    'customerKey', v_package.customer_key,
    'customerName', v_package.customer_name,
    'status', v_package.status,
    'createdAt', v_package.created_at,
    'orders', coalesce((
      select jsonb_agg(
        jsonb_build_object(
          'orderId', o.id,
          'orderNo', o.order_no,
          'status', o.status::text,
          'createdAt', o.created_at,
          'items', coalesce((
            select jsonb_agg(
              jsonb_build_object(
                'orderItemId', oi.id,
                'productId', oi.product_id,
                'sku', p.sku,
                'name', p.name,
                'quantity', oi.quantity,
                'packedQuantity', oi.packed_quantity,
                'scannedQuantity', oi.scanned_quantity,
                'packageQuantity', coalesce(ppi.quantity, 0)
              ) order by p.sku
            )
            from public.order_items oi
            join public.products p on p.id = oi.product_id
            left join public.packing_package_items ppi
              on ppi.package_id = v_package.id
              and ppi.order_item_id = oi.id
            where oi.order_id = o.id
          ), '[]'::jsonb)
        ) order by o.created_at, o.id
      )
      from public.orders o
      join public.customers c on c.id = o.customer_id
      where o.owner_id = v_package.owner_id
        and o.deleted_at is null
        and o.payment_status = 'paid'
        and public.customer_identity_key(c.name, c.nickname, c.contact) = v_package.customer_key
        and (
          o.status in ('pending', 'packing')
          or exists (
            select 1
            from public.packing_package_items ppi
            where ppi.package_id = v_package.id and ppi.order_id = o.id
          )
        )
    ), '[]'::jsonb),
    'scannedCount', coalesce((
      select sum(ppi.quantity)
      from public.packing_package_items ppi
      where ppi.package_id = v_package.id
    ), 0),
    'orderCount', coalesce((
      select count(distinct ppi.order_id)
      from public.packing_package_items ppi
      where ppi.package_id = v_package.id
    ), 0)
  );
end;
$function$;

notify pgrst, 'reload schema';
commit;
