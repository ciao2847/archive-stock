-- Public fanmade claims may exceed physical stock. Ordinary orders still
-- reserve stock. Packing continues to check and deduct actual stock.
create or replace function private.is_fanmade_preorder(p_order uuid)
returns boolean language sql stable set search_path='' as $$
  select exists (
    select 1 from public.orders o
    join public.claim_submissions s on s.id=o.claim_submission_id
    join public.fanmade_forms f on f.form_id=s.form_id and f.owner_id=o.owner_id
    where o.id=p_order
  );
$$;
create or replace function private.fanmade_stock_reserved(p_id uuid,p_exclude uuid default null)
returns integer language sql stable set search_path='' as $$
  select coalesce(sum(greatest(i.quantity-i.packed_quantity,0)),0)::integer
  from public.order_items i join public.orders o on o.id=i.order_id
  where i.product_id=p_id and i.id is distinct from p_exclude and o.deleted_at is null
    and o.status in ('pending','packing') and not private.is_fanmade_preorder(o.id);
$$;
revoke all on function private.is_fanmade_preorder(uuid),private.fanmade_stock_reserved(uuid,uuid)
  from public,anon,authenticated;

create or replace function private.guard_fanmade_order_item() returns trigger language plpgsql security definer set search_path='' as $$
declare p record; active_order boolean; v_exclude uuid:=new.id; begin
 select deleted_at is null and status in ('pending','packing') into active_order from public.orders where id=new.order_id;
 if not coalesce(active_order,false) or private.is_fanmade_preorder(new.order_id) then return new; end if;
 select id,stock into p from public.products where id=new.product_id and inventory_kind='fanmade' for update;
 if not found then return new; end if;
 -- The existing claim projection uses INSERT ... ON CONFLICT DO UPDATE.
 -- Its BEFORE INSERT fires even for an existing line; exclude that line once.
 if tg_op='INSERT' then
   select id into v_exclude from public.order_items where order_id=new.order_id and product_id=new.product_id;
 end if;
 if p.stock < private.fanmade_stock_reserved(p.id,v_exclude)+greatest(new.quantity-new.packed_quantity,0) then
   raise exception using errcode='P0001',message='飯製商品庫存不足，請重新整理數量';
 end if;
 return new;
end $$;
create or replace function private.check_fanmade_balance() returns trigger language plpgsql security definer set search_path='' as $$
declare p record; begin
 for p in select id,stock from public.products where inventory_kind='fanmade'
   and ((tg_table_name='products' and id=new.id) or (tg_table_name='orders' and id in(select product_id from public.order_items where order_id=new.id)))
   order by id for update loop
   if p.stock < private.fanmade_stock_reserved(p.id) then raise exception '實際庫存不可低於已預留數量'; end if;
 end loop;
 return new;
end $$;

create or replace function public.get_fanmade_page(p_token uuid,p_ip uuid,p_page integer default 1,p_query text default '') returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare v_form bigint;v_owner uuid;v_total integer;v_items jsonb;
begin
  select f.id,f.owner_id into v_form,v_owner from public.claim_forms f
  join public.fanmade_forms ff on ff.form_id=f.id and ff.owner_id=f.owner_id where f.public_token=p_token;
  if not found then return null; end if;
  if p_page is null or p_page not between 1 and 10000 or p_query is null or length(p_query)>100 then raise exception 'invalid page'; end if;
  select count(distinct d.catalog_group_id) into v_total
  from public.claim_form_products l join public.products p on p.id=l.product_id join public.fanmade_details d on d.product_id=p.id
  where l.form_id=v_form and p.owner_id=v_owner and p.work_id=p_ip and l.is_enabled and d.is_active
    and (p_query='' or position(lower(p_query) in lower(d.title||' '||d.craft))>0);
  with matching as (
    select d.catalog_group_id,min(l.sort_order) sort_order
    from public.claim_form_products l join public.products p on p.id=l.product_id join public.fanmade_details d on d.product_id=p.id
    where l.form_id=v_form and p.owner_id=v_owner and p.work_id=p_ip and l.is_enabled and d.is_active
      and (p_query='' or position(lower(p_query) in lower(d.title||' '||d.craft))>0)
    group by d.catalog_group_id
  ), chosen as (
    select * from matching order by sort_order,catalog_group_id limit 12 offset (p_page-1)*12
  ), items as (
    select g.sort_order group_order,g.catalog_group_id,l.sort_order,d.craft,p.id,
      jsonb_build_object('id',p.id,'catalogGroupId',d.catalog_group_id,'sku',p.sku,'title',d.title,
        'name',d.title||'｜'||d.craft,'work',w.title_zh,'craft',d.craft,'category','飯製海報','price',l.unit_price,
        'available',greatest(0,p.stock-private.fanmade_reserved(p.id)),
        'maxQuantity',l.max_quantity_per_customer,
        'thumbnailPath',coalesce(p.image_paths[2],p.image_paths[1]),'videoAvailable',j.status='ready',
        'posterPath',case when j.status='ready' then j.owner_id::text||'/'||j.product_id::text||'/'||j.id::text||'/'||j.lease_token::text||'/poster.webp' else null end) item
    from chosen g join public.fanmade_details d on d.catalog_group_id=g.catalog_group_id and d.owner_id=v_owner
    join public.products p on p.id=d.product_id and p.owner_id=v_owner and p.work_id=p_ip
    join public.claim_form_products l on l.product_id=p.id and l.form_id=v_form
    left join public.works w on w.id=p.work_id left join private.fanmade_video_jobs j on j.id=d.video_job_id
    where l.is_enabled and d.is_active
  ) select coalesce(jsonb_agg(item order by group_order,catalog_group_id,sort_order,craft,id),'[]') into v_items from items;
  return jsonb_build_object('products',v_items,'total',v_total,'page',p_page,'hasMore',p_page*12<v_total);
end $$;

-- A limit belongs to one form and one variant. Price stays owner-wide.
create or replace function public.set_fanmade_limit(p_owner_id uuid,p_form_id bigint,p_product_id uuid,p_limit integer)
returns jsonb language plpgsql security invoker set search_path='' as $$
begin
  if auth.uid() is null or coalesce(public.my_role()::text,'') not in ('admin','staff')
    or (public.my_role()<>'admin' and p_owner_id is distinct from private.current_inventory_owner_id())
    then raise exception 'owner access required'; end if;
  if p_limit is null or p_limit not between 1 and 99 then raise exception '單次限購數量須為 1 至 99'; end if;
  update public.claim_form_products l set max_quantity_per_customer=p_limit
  from public.fanmade_forms f, public.fanmade_details d
  where l.form_id=f.form_id and f.form_id=p_form_id and f.owner_id=p_owner_id
    and d.product_id=l.product_id and d.product_id=p_product_id and d.owner_id=p_owner_id;
  if not found then raise exception '請先將商品加入飯製表單'; end if;
  return jsonb_build_object('saved',true);
end $$;
revoke all on function public.set_fanmade_limit(uuid,bigint,uuid,integer) from public,anon;
grant execute on function public.set_fanmade_limit(uuid,bigint,uuid,integer) to authenticated;

create or replace function public.get_fanmade_catalog(p_owner_id uuid,p_page integer default 1,p_query text default '',p_form_id bigint default null)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_base jsonb;v_total integer;v_variants integer;v_items jsonb;
begin
  if p_page is null or p_page not between 1 and 10000 or p_query is null or length(p_query)>100 then raise exception 'invalid page'; end if;
  v_base:=public.manage_fanmade(p_owner_id,'list',jsonb_build_object('page',1,'query',p_query,'formId',p_form_id));
  with matching as (
    select d.catalog_group_id
    from public.fanmade_details d join public.products p on p.id=d.product_id left join public.works w on w.id=p.work_id
    where d.owner_id=p_owner_id and (p_query='' or position(lower(p_query) in lower(coalesce(p.sku,'')||' 海報 '||d.title||' '||d.craft||' '||coalesce(w.title_zh,'')))>0)
    group by d.catalog_group_id
  ) select count(distinct d.catalog_group_id),count(*) into v_total,v_variants
    from matching g join public.fanmade_details d on d.catalog_group_id=g.catalog_group_id and d.owner_id=p_owner_id;
  with matching as (
    select d.catalog_group_id,max(p.created_at) newest
    from public.fanmade_details d join public.products p on p.id=d.product_id left join public.works w on w.id=p.work_id
    where d.owner_id=p_owner_id and (p_query='' or position(lower(p_query) in lower(coalesce(p.sku,'')||' 海報 '||d.title||' '||d.craft||' '||coalesce(w.title_zh,'')))>0)
    group by d.catalog_group_id
  ), chosen as (
    select * from matching order by newest desc,catalog_group_id limit 24 offset (p_page-1)*24
  ), items as (
    select g.newest,g.catalog_group_id,d.craft,p.id,
      jsonb_build_object('id',p.id,'catalogGroupId',d.catalog_group_id,'sku',p.sku,'title',d.title,'craft',d.craft,
        'ip',coalesce(w.title_zh,'未分類'),'ipId',p.work_id,'stock',p.stock,'reserved',private.fanmade_reserved(p.id),
        'active',d.is_active,'imagePaths',p.image_paths,'updatedAt',p.updated_at,'videoStatus',j.status,'videoError',j.error,
        'videoPath',case when j.status='ready' and j.owner_id=p_owner_id and j.product_id=p.id
          then j.owner_id::text||'/'||j.product_id::text||'/'||j.id::text||'/'||j.lease_token::text||'/video.mp4' end,
        'maxQuantity',(select l.max_quantity_per_customer from public.claim_form_products l where l.product_id=p.id and l.form_id=p_form_id),
        'listed',exists(select 1 from public.claim_form_products l where l.product_id=p.id and l.form_id=p_form_id)) item
    from chosen g join public.fanmade_details d on d.catalog_group_id=g.catalog_group_id and d.owner_id=p_owner_id
    join public.products p on p.id=d.product_id left join public.works w on w.id=p.work_id
    left join private.fanmade_video_jobs j on j.id=d.video_job_id
  ) select coalesce(jsonb_agg(item order by newest desc,catalog_group_id,craft,id),'[]') into v_items from items;
  return v_base||jsonb_build_object('products',v_items,'total',v_total,'variantTotal',v_variants);
end $$;
