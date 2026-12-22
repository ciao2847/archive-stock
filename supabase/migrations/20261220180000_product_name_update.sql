-- Rename a product inline from the order list. Named preorders only change the
-- item name (the existing trigger rebuilds「國旗 作品 品項」); other products
-- change the name directly. Order listings follow through their sync trigger.
create or replace function public.set_product_name(p_product_id uuid,p_name text)
returns text language plpgsql security invoker set search_path='' as $$
declare v_owner uuid; v_item text; v_name text;
  v_text text:=btrim(regexp_replace(btrim(coalesce(p_name,'')),'^([🇦-🇿]{2}[[:space:]]*)+',''));
begin
  if (select auth.uid()) is null or coalesce((select public.my_role())::text,'') not in ('admin','staff') then
    raise exception 'employee access required';
  end if;
  select owner_id,preorder_item_name into v_owner,v_item from public.products where id=p_product_id for update;
  if not found then raise exception '找不到商品，請重新整理'; end if;
  if (select public.my_role())<>'admin' and v_owner is distinct from (select private.current_inventory_owner_id()) then
    raise exception 'owner access required';
  end if;
  if v_item is not null then
    if length(v_text)>200 then raise exception '品項名稱最多 200 字'; end if;
    update public.products set preorder_item_name=v_text,updated_at=now() where id=p_product_id;
  else
    if length(v_text) not between 1 and 300 then raise exception '商品名稱需為 1 至 300 字'; end if;
    update public.products set name=v_text,updated_at=now() where id=p_product_id;
  end if;
  select name into v_name from public.products where id=p_product_id;
  if length(v_name)>300 then raise exception '組合後的商品名稱最多 300 字元'; end if;
  return v_name;
end $$;
revoke all on function public.set_product_name(uuid,text) from public,anon;
grant execute on function public.set_product_name(uuid,text) to authenticated;
