begin;

create or replace function private.manage_packing_addons(p_package_id uuid,p_action text,p_input jsonb) returns jsonb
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
   -- Number an addition after the order it extends (HD-…-A1, -A2…) so staff can see
   -- which order it belongs to. Cancelled additions keep their number; skip taken ones.
   perform 1 from public.orders where id=v_parent.id for update;
   select count(*) into v_n from private.packing_addon_orders where parent_order_id=v_parent.id;
   loop
     v_n:=v_n+1;
     exit when not exists(select 1 from public.orders where order_no=v_parent.order_no||'-A'||v_n);
   end loop;
   insert into public.orders(order_no,owner_id,customer_id,payment_status,status,notes,sales_channel,created_by)
     values(v_parent.order_no||'-A'||v_n,v_package.owner_id,v_parent.customer_id,'pending','pending',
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

commit;
