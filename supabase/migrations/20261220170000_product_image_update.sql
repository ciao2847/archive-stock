-- Replace only a product's image from the order list (preorder and fanmade
-- cards). Other product fields, stock and costs are left untouched.
create or replace function public.set_product_image(p_product_id uuid,p_image_paths text[])
returns boolean language plpgsql security invoker set search_path='' as $$
declare v_owner uuid;
begin
  if (select auth.uid()) is null or coalesce((select public.my_role())::text,'') not in ('admin','staff') then
    raise exception 'employee access required';
  end if;
  select owner_id into v_owner from public.products where id=p_product_id for update;
  if not found then raise exception '找不到商品，請重新整理'; end if;
  if (select public.my_role())<>'admin' and v_owner is distinct from (select private.current_inventory_owner_id()) then
    raise exception 'owner access required';
  end if;
  if cardinality(p_image_paths) is distinct from 2 or p_image_paths[1]!~'^[0-9a-f-]{36}/main\.webp$'
    or p_image_paths[2] is distinct from replace(p_image_paths[1],'/main.webp','/thumb.webp') then
    raise exception '請先上傳完整商品圖片';
  end if;
  if (select count(*) from storage.objects where bucket_id='product-images' and name=any(p_image_paths)
      and owner_id=(select auth.uid())::text)<>2 then
    raise exception '圖片不存在或無權使用';
  end if;
  update public.products set image_paths=p_image_paths,updated_at=now() where id=p_product_id;
  return found;
end $$;
revoke all on function public.set_product_image(uuid,text[]) from public,anon;
grant execute on function public.set_product_image(uuid,text[]) to authenticated;
