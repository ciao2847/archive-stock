begin;

-- Append-only payment evidence and order links stay private; the authenticated
-- RPC below is the only client entry point and always checks package ownership.
create table private.packing_addon_payments (
  id uuid primary key,
  package_id uuid not null references public.packing_packages(id),
  owner_id uuid not null references public.inventory_databases(id),
  addon_ids uuid[] not null,
  amount numeric(12,2) not null check(amount>=0),
  method text not null check(method in ('cash','transfer','card','other')),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now()
);
create index packing_addon_payments_package_idx on private.packing_addon_payments(package_id);
create index packing_addon_payments_owner_idx on private.packing_addon_payments(owner_id);
create index packing_addon_payments_creator_idx on private.packing_addon_payments(created_by);
create table private.packing_addon_orders (
  order_id uuid primary key references public.orders(id),
  package_id uuid not null references public.packing_packages(id),
  parent_order_id uuid not null references public.orders(id),
  owner_id uuid not null references public.inventory_databases(id),
  request_id uuid not null unique,
  request_payload jsonb not null,
  scan_value text not null,
  state text not null default 'pending' check(state in ('pending','paid','cancelled','refunded')),
  payment_id uuid references private.packing_addon_payments(id),
  created_by uuid not null references public.profiles(id),
  created_at timestamptz not null default now(),
  cancelled_at timestamptz,
  check((state in ('paid','refunded'))=(payment_id is not null))
);
create index packing_addon_orders_package_idx on private.packing_addon_orders(package_id);
create index packing_addon_orders_parent_idx on private.packing_addon_orders(parent_order_id);
create index packing_addon_orders_owner_idx on private.packing_addon_orders(owner_id);
create index packing_addon_orders_payment_idx on private.packing_addon_orders(payment_id);
create index packing_addon_orders_creator_idx on private.packing_addon_orders(created_by);
alter table private.packing_addon_orders enable row level security;
alter table private.packing_addon_payments enable row level security;
revoke all on private.packing_addon_orders,private.packing_addon_payments from public,anon,authenticated;

create table private.packing_addon_refunds (
 id uuid primary key,
 order_id uuid not null unique references private.packing_addon_orders(order_id),
 payment_id uuid not null references private.packing_addon_payments(id),
 package_id uuid not null references public.packing_packages(id),
 owner_id uuid not null references public.inventory_databases(id),
 amount numeric(12,2) not null check(amount>=0),
 method text not null check(method in ('cash','transfer','card','other')),
 created_by uuid not null references public.profiles(id),
 created_at timestamptz not null default now()
);
create index packing_addon_refunds_payment_idx on private.packing_addon_refunds(payment_id);
create index packing_addon_refunds_package_idx on private.packing_addon_refunds(package_id);
create index packing_addon_refunds_owner_idx on private.packing_addon_refunds(owner_id);
create index packing_addon_refunds_creator_idx on private.packing_addon_refunds(created_by);
alter table private.packing_addon_refunds enable row level security;
revoke all on private.packing_addon_refunds from public,anon,authenticated;

create function private.packing_addon_payload(p_package_id uuid) returns jsonb
language sql stable set search_path='' as $$
 select jsonb_build_object('addons',coalesce(jsonb_agg(jsonb_build_object(
   'orderId',a.order_id,'orderNo',o.order_no,'parentOrderId',a.parent_order_id,
   'state',a.state,'createdAt',a.created_at,'paymentMethod',pay.method,'refundMethod',ref.method,'refundedAt',ref.created_at,
   'amount',i.quantity*i.unit_price,'quantity',i.quantity,'unitPrice',i.unit_price,
   'productId',i.product_id,'name',p.name,'sku',p.sku
 ) order by a.created_at,a.order_id),'[]'::jsonb))
 from private.packing_addon_orders a join public.orders o on o.id=a.order_id
 join public.order_items i on i.order_id=o.id join public.products p on p.id=i.product_id
 left join private.packing_addon_payments pay on pay.id=a.payment_id
 left join private.packing_addon_refunds ref on ref.order_id=a.order_id
 where a.package_id=p_package_id;
$$;
revoke all on function private.packing_addon_payload(uuid) from public,anon,authenticated;

create function private.manage_packing_addons(p_package_id uuid,p_action text,p_input jsonb) returns jsonb
language plpgsql security definer set search_path='' as $$
declare
 v_package public.packing_packages%rowtype;
 v_parent public.orders%rowtype;
 v_product public.products%rowtype;
 v_addon private.packing_addon_orders%rowtype;
 v_payment private.packing_addon_payments%rowtype;
 v_refund private.packing_addon_refunds%rowtype;
 v_label public.product_qr_labels%rowtype;
 v_item public.order_items%rowtype;
 v_ids uuid[]; v_id uuid; v_product_id uuid; v_order_id uuid; v_request uuid;
 v_value text; v_method text; v_quantity integer; v_price numeric; v_amount numeric;
 v_total numeric; v_reserved integer; v_available integer; v_n integer; v_scan_method text;
begin
 if (select auth.uid()) is null or coalesce((select public.my_role())::text,'') not in ('admin','staff') then
   raise exception 'employee access required';
 end if;
 if p_action not in ('list','inspect','add','checkout','cancel','refund') or p_action is null
   or jsonb_typeof(p_input) is distinct from 'object' then raise exception 'invalid addon request'; end if;
 select * into v_package from public.packing_packages pp where pp.id=p_package_id
   and (pp.owner_id=(select private.current_inventory_owner_id()) or (select public.my_role())='admin') for update;
 if not found then raise exception 'packing package not found'; end if;
 if p_action='list' then return private.packing_addon_payload(p_package_id); end if;

 -- Idempotent retries may arrive after the package has already been completed.
 if p_action='add' then
   v_request:=(p_input->>'requestId')::uuid;
   if v_request is null then raise exception 'invalid addon request'; end if;
   select * into v_addon from private.packing_addon_orders where request_id=v_request;
   if found then
     if v_addon.package_id<>p_package_id or v_addon.request_payload is distinct from p_input then raise exception 'addon request changed'; end if;
     return private.packing_addon_payload(p_package_id);
   end if;
 elsif p_action='checkout' then
   v_request:=(p_input->>'requestId')::uuid;
   v_method:=p_input->>'method'; v_amount:=(p_input->>'amount')::numeric;
   if v_request is null or v_method is null or v_method not in ('cash','transfer','card','other')
     or v_amount is null or v_amount<0 or v_amount<>round(v_amount,2)
     or jsonb_typeof(p_input->'orderIds') is distinct from 'array' then raise exception 'invalid addon payment'; end if;
   select array_agg(value::uuid order by value::uuid) into v_ids from jsonb_array_elements_text(p_input->'orderIds');
   if coalesce(cardinality(v_ids),0) not between 1 and 100
     or cardinality(v_ids)<>(select count(distinct x) from unnest(v_ids)x) then raise exception 'invalid addon payment'; end if;
   select * into v_payment from private.packing_addon_payments where id=v_request;
   if found then
     if v_payment.package_id<>p_package_id or v_payment.addon_ids is distinct from v_ids
       or v_payment.method<>v_method or v_payment.amount<>v_amount then raise exception 'addon request changed'; end if;
     return private.packing_addon_payload(p_package_id);
   end if;
 elsif p_action='refund' then
   v_request:=(p_input->>'requestId')::uuid; v_method:=p_input->>'method'; v_amount:=(p_input->>'amount')::numeric;
   if v_request is null or v_method is null or v_method not in ('cash','transfer','card','other') or v_amount is null or v_amount<0 or v_amount<>round(v_amount,2) then raise exception 'invalid addon payment'; end if;
   select * into v_refund from private.packing_addon_refunds where id=v_request;
   if found then
     if v_refund.package_id<>p_package_id or v_refund.order_id is distinct from (p_input->>'orderId')::uuid or v_refund.method<>v_method or v_refund.amount<>v_amount then raise exception 'addon request changed'; end if;
     return private.packing_addon_payload(p_package_id);
   end if;
 end if;
 if v_package.status<>'packing' then raise exception 'package is closed'; end if;

 if p_action in ('inspect','add') then
   v_value:=btrim(p_input->>'value');
   if v_value is null or length(v_value)>2048 then raise exception 'invalid addon scan'; end if;
   if v_value ~* '^A[0-9]{6}$' then
     v_value:=upper(v_value);
     select * into v_product from public.products where upper(sku)=upper(v_value);
   elsif v_value ~* '^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$' then
     v_value:=lower(v_value);
     select * into v_label from public.product_qr_labels where token=v_value::uuid and status='active';
     if not found then raise exception 'addon label is unavailable'; end if;
     select * into v_product from public.products where id=v_label.product_id;
   else raise exception 'invalid addon scan'; end if;
   if v_product.id is null or v_product.owner_id<>v_package.owner_id or v_product.merged_into_product_id is not null then
     raise exception 'addon product not found';
   end if;
   if v_label.id is not null and exists(
     select 1 from private.packing_addon_orders a where a.scan_value=v_value and a.state='pending'
   ) then raise exception 'addon label is already reserved'; end if;
   -- Lock the stock row before comparing against all outstanding reservations.
   select * into v_product from public.products where id=v_product.id for update;
   select coalesce(sum(greatest(i.quantity-i.packed_quantity,0)),0) into v_reserved
     from public.order_items i join public.orders o on o.id=i.order_id
     where i.product_id=v_product.id and o.deleted_at is null and o.status in ('pending','packing');
   v_available:=case
     when v_product.status in ('in_stock','reserved','packing') then greatest(0,v_product.stock-v_reserved)
     else 0
   end;
   if p_action='inspect' then
     return jsonb_build_object('productId',v_product.id,'sku',v_product.sku,'name',v_product.name,
       'price',coalesce(v_product.price,0),'available',v_available,'imagePaths',v_product.image_paths,'value',v_value);
   end if;
   if v_product.status not in ('in_stock','reserved','packing') then raise exception 'insufficient addon stock'; end if;
   v_quantity:=(p_input->>'quantity')::integer; v_price:=(p_input->>'unitPrice')::numeric;
   if v_quantity is null or v_quantity not between 1 and 99 or v_price is null or v_price<0 or v_price>99999999.99
     or v_price<>round(v_price,2) then raise exception 'invalid addon item'; end if;
   if v_quantity>v_available then raise exception 'insufficient addon stock'; end if;
   select o.* into v_parent from public.orders o join public.customers c on c.id=o.customer_id
     where o.owner_id=v_package.owner_id and o.deleted_at is null and o.payment_status='paid'
       and o.status in ('pending','packing')
       and public.customer_identity_key(c.name,c.nickname,c.contact)=v_package.customer_key
       and not exists(select 1 from private.packing_addon_orders a where a.order_id=o.id)
     order by exists(
       select 1 from public.packing_package_items ppi where ppi.package_id=p_package_id and ppi.order_id=o.id
     ) desc, o.created_at, o.id limit 1;
   if not found then raise exception 'addon parent order not found'; end if;
   if (select count(*) from private.packing_addon_orders where package_id=p_package_id and state='pending')>=100 then raise exception 'too many pending addons'; end if;
   insert into public.orders(owner_id,customer_id,payment_status,status,notes,sales_channel,created_by)
     values(v_package.owner_id,v_parent.customer_id,'pending','pending',
       '包貨追加｜原訂單 '||v_parent.order_no||'｜包裹 '||v_package.package_no,'direct',(select auth.uid())) returning id into v_order_id;
   insert into public.order_items(order_id,product_id,quantity,unit_price) values(v_order_id,v_product.id,v_quantity,v_price);
   insert into private.packing_addon_orders(order_id,package_id,parent_order_id,owner_id,request_id,request_payload,scan_value,created_by)
     values(v_order_id,p_package_id,v_parent.id,v_package.owner_id,v_request,p_input,v_value,(select auth.uid()));
   update public.products set status='reserved',updated_at=now() where id=v_product.id;
 elsif p_action='cancel' then
   select * into v_addon from private.packing_addon_orders where order_id=(p_input->>'orderId')::uuid and package_id=p_package_id for update;
   if not found then raise exception 'addon order not found'; end if;
   if v_addon.state='cancelled' then return private.packing_addon_payload(p_package_id); end if;
   if v_addon.state<>'pending' then raise exception 'paid addon cannot be cancelled'; end if;
   update private.packing_addon_orders set state='cancelled',cancelled_at=now() where order_id=v_addon.order_id;
   update public.orders set status='cancelled',updated_at=now() where id=v_addon.order_id;
   update public.products p set status=case when p.stock<=0 then 'packed'::public.product_status
     when exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id
       where i.product_id=p.id and o.deleted_at is null and o.status in ('pending','packing') and i.quantity>i.packed_quantity)
       then 'reserved'::public.product_status else 'in_stock'::public.product_status end,updated_at=now()
     where p.id in(select product_id from public.order_items where order_id=v_addon.order_id);
 elsif p_action='refund' then
   select * into v_addon from private.packing_addon_orders where order_id=(p_input->>'orderId')::uuid and package_id=p_package_id for update;
   if not found or v_addon.state<>'paid' then raise exception 'addon is not refundable'; end if;
   perform 1 from public.orders where id=v_addon.order_id for update;
   perform 1 from public.products where id in(select product_id from public.order_items where order_id=v_addon.order_id) order by id for update;
   select sum(quantity*unit_price) into v_total from public.order_items where order_id=v_addon.order_id;
   if v_total<>v_amount then raise exception 'addon refund must equal total'; end if;
   if exists(select 1 from public.order_items where order_id=v_addon.order_id and (packed_quantity<>0 or scanned_quantity<>quantity)) then raise exception 'addon is not refundable'; end if;
   insert into private.packing_addon_refunds(id,order_id,payment_id,package_id,owner_id,amount,method,created_by)
     values(v_request,v_addon.order_id,v_addon.payment_id,p_package_id,v_package.owner_id,v_amount,v_method,(select auth.uid()));
   update private.packing_addon_orders set state='refunded',cancelled_at=now() where order_id=v_addon.order_id;
   update public.orders set status='cancelled',payment_status='pending',updated_at=now() where id=v_addon.order_id;
   update public.product_qr_labels set status='active',used_order_id=null,used_by=null,used_at=null where used_order_id=v_addon.order_id and status='used';
   update public.order_items set scanned_quantity=0 where order_id=v_addon.order_id;
   update public.packing_scans set is_valid=false where order_id=v_addon.order_id and package_id=p_package_id;
   delete from public.packing_package_items where order_id=v_addon.order_id and package_id=p_package_id;
   update public.products p set status=case when p.stock<=0 then 'packed'::public.product_status
     when exists(select 1 from public.order_items i join public.orders o on o.id=i.order_id where i.product_id=p.id and o.deleted_at is null and o.status in ('pending','packing') and i.quantity>i.packed_quantity)
       then 'reserved'::public.product_status else 'in_stock'::public.product_status end,updated_at=now()
     where p.id in(select product_id from public.order_items where order_id=v_addon.order_id);
 elsif p_action='checkout' then
   perform 1 from private.packing_addon_orders where package_id=p_package_id and order_id=any(v_ids) order by order_id for update;
   if (select count(*) from private.packing_addon_orders a join public.orders o on o.id=a.order_id
      where a.package_id=p_package_id and a.order_id=any(v_ids) and a.state='pending'
      and o.payment_status='pending' and o.deleted_at is null and o.status='pending')<>cardinality(v_ids) then raise exception 'addon orders changed'; end if;
   perform 1 from public.orders where id=any(v_ids) order by id for update;
   perform 1 from public.products where id in(select product_id from public.order_items where order_id=any(v_ids)) order by id for update;
   if exists (
     select 1 from public.products p where p.id in(select product_id from public.order_items where order_id=any(v_ids))
       and p.stock < (select coalesce(sum(greatest(i.quantity-i.packed_quantity,0)),0)
         from public.order_items i join public.orders o on o.id=i.order_id
         where i.product_id=p.id and o.deleted_at is null and o.status in ('pending','packing'))
   ) then raise exception 'insufficient addon stock'; end if;
   select sum(quantity*unit_price) into v_total from public.order_items where order_id=any(v_ids);
   if v_total is null or v_total<>v_amount then raise exception 'addon payment must equal total'; end if;
   insert into private.packing_addon_payments(id,package_id,owner_id,addon_ids,amount,method,created_by)
     values(v_request,p_package_id,v_package.owner_id,v_ids,v_amount,v_method,(select auth.uid()));
   update private.packing_addon_orders set state='paid',payment_id=v_request where order_id=any(v_ids);
   update public.orders set payment_status='paid',updated_at=now() where id=any(v_ids);
   -- Scan the exact additional order, never another older order for the same SKU.
   for v_item in select * from public.order_items where order_id=any(v_ids) order by order_id,id for update loop
     select * into v_addon from private.packing_addon_orders where order_id=v_item.order_id;
     for v_n in 1..v_item.quantity loop
       v_label:=null; v_scan_method:='manual_sku';
       if v_n=1 and v_addon.scan_value !~* '^A[0-9]{6}$' then
         select * into v_label from public.product_qr_labels where token=v_addon.scan_value::uuid and product_id=v_item.product_id and status='active' for update;
         v_scan_method:='qr';
       else
         select q.* into v_label from public.product_qr_labels q where q.product_id=v_item.product_id and q.status='active'
           and not exists(select 1 from private.packing_addon_orders a where a.state='pending' and a.scan_value=q.token::text)
           and not exists(select 1 from private.packing_addon_orders a where a.order_id=any(v_ids) and a.order_id<>v_item.order_id and a.scan_value=q.token::text)
           order by q.created_at,q.id limit 1 for update;
       end if;
       if v_label.id is null then raise exception 'addon label is unavailable'; end if;
       update public.product_qr_labels set status='used',used_order_id=v_item.order_id,used_by=(select auth.uid()),used_at=now() where id=v_label.id;
       insert into public.packing_scans(order_id,product_id,scanned_by,is_valid,scan_method,package_id,order_item_id)
         values(v_item.order_id,v_item.product_id,(select auth.uid()),true,v_scan_method,p_package_id,v_item.id);
     end loop;
     update public.order_items set scanned_quantity=quantity where id=v_item.id;
     insert into public.packing_package_items(package_id,order_id,order_item_id,product_id,quantity)
       values(p_package_id,v_item.order_id,v_item.id,v_item.product_id,v_item.quantity);
   end loop;
 end if;
 return private.packing_addon_payload(p_package_id);
end;
$$;
revoke all on function private.manage_packing_addons(uuid,text,jsonb) from public,anon,authenticated;
grant execute on function private.manage_packing_addons(uuid,text,jsonb) to authenticated;
create function public.manage_packing_addons(p_package_id uuid,p_action text,p_input jsonb default '{}'::jsonb) returns jsonb
language sql set search_path='' as $$ select private.manage_packing_addons(p_package_id,p_action,p_input); $$;
revoke all on function public.manage_packing_addons(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_packing_addons(uuid,text,jsonb) to authenticated;

-- Other order editors must not bypass the additional-order payment ledger.
create function private.guard_packing_addon_order() returns trigger
language plpgsql security definer set search_path='' as $$
declare v_state text;
begin
 select state into v_state from private.packing_addon_orders where order_id=old.id;
 if not found then return case when tg_op='DELETE' then old else new end; end if;
 if tg_op='DELETE' then raise exception 'manage additional orders from packing'; end if;
 if new.customer_id is distinct from old.customer_id or new.owner_id is distinct from old.owner_id
   or new.deleted_at is distinct from old.deleted_at or new.discount is distinct from old.discount
   or new.shipping_income is distinct from old.shipping_income or new.platform_fee is distinct from old.platform_fee
   or new.seller_shipping_cost is distinct from old.seller_shipping_cost then raise exception 'manage additional orders from packing'; end if;
 if (v_state='pending' and (new.payment_status<>'pending' or new.status<>'pending'))
   or (v_state in ('cancelled','refunded') and new.status<>'cancelled')
   or (v_state='paid' and (new.payment_status<>'paid' or new.status='cancelled')) then raise exception 'manage additional orders from packing'; end if;
 return new;
end;
$$;
create function private.guard_packing_addon_item() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if tg_op='INSERT' then
   if exists(select 1 from private.packing_addon_orders where order_id=new.order_id) then raise exception 'manage additional orders from packing'; end if;
   return new;
 end if;
 if exists(select 1 from private.packing_addon_orders where order_id=old.order_id)
   and (tg_op='DELETE' or new.order_id is distinct from old.order_id or new.product_id is distinct from old.product_id
     or new.quantity is distinct from old.quantity or new.unit_price is distinct from old.unit_price) then raise exception 'manage additional orders from packing'; end if;
 return case when tg_op='DELETE' then old else new end;
end;
$$;
create function private.guard_pending_packing_addons() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.status in ('packed','shipped') and old.status='packing' and exists(
   select 1 from private.packing_addon_orders where package_id=old.id and state='pending'
 ) then raise exception 'unpaid additions remain in this package'; end if;
 return new;
end;
$$;
revoke all on function private.guard_packing_addon_order(),private.guard_packing_addon_item(),private.guard_pending_packing_addons() from public,anon,authenticated;
create trigger guard_packing_addon_order before update or delete on public.orders for each row execute function private.guard_packing_addon_order();
create trigger guard_packing_addon_item before insert or update or delete on public.order_items for each row execute function private.guard_packing_addon_item();
create trigger guard_pending_packing_addons before update on public.packing_packages for each row execute function private.guard_pending_packing_addons();
-- Pending additional orders hold their physical QR label until payment or cancellation.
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

  if p_label_id is not null and exists(
    select 1 from private.packing_addon_orders a join public.product_qr_labels q on a.scan_value=q.token::text
    where a.state='pending' and q.id=p_label_id
  ) then
    return query select false, 'addon_label_reserved', v_product.id, v_product.sku, null::uuid, null::text, null::uuid;
    return;
  end if;
  if p_label_id is null then
    select * into v_label
    from public.product_qr_labels q
    where q.product_id = p_product_id and q.status = 'active'
      and not exists(select 1 from private.packing_addon_orders a where a.state='pending' and a.scan_value=q.token::text)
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
  if exists(select 1 from private.packing_addon_orders a where a.state='pending' and a.scan_value=v_label.token::text) then
    return query select false,'addon_label_reserved',v_label.product_id,p.sku from public.products p where p.id=v_label.product_id; return;
  end if;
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
notify pgrst, 'reload schema';
commit;
