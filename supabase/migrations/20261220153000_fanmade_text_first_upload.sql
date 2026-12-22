-- Fanmade text batches create products from text only. Images and videos are
-- uploaded afterwards from the order list, so an empty imagePaths array is
-- accepted by 'batch' and a new 'image' action sets a product's image later.
create or replace function public.manage_fanmade(p_owner_id uuid,p_action text,p_input jsonb default '{}')
returns jsonb language plpgsql security invoker set search_path='' as $$
declare v_price numeric; v_form bigint; v_id uuid; v_work uuid; v_item jsonb; v_ids uuid[]:='{}'; v_paths text[];
 v_batch uuid; v_payload jsonb; v_receipt private.fanmade_batches%rowtype; v_job uuid; v_row record;
 v_page integer:=greatest(1,least(coalesce((p_input->>'page')::integer,1),10000)); v_query text:=left(coalesce(p_input->>'query',''),100);
begin
 if (select auth.uid()) is null or coalesce((select public.my_role())::text,'') not in ('admin','staff') then raise exception 'employee access required'; end if;
 if p_owner_id is null or ((select public.my_role())<>'admin' and p_owner_id is distinct from (select private.current_inventory_owner_id())) then raise exception 'owner access required'; end if;
 if p_action='list' then
   select unit_price into v_price from public.fanmade_settings where owner_id=p_owner_id;
 else
   select unit_price into v_price from public.fanmade_settings where owner_id=p_owner_id for update;
 end if;
 if p_action='list' then
   return jsonb_build_object('price',v_price,'forms',coalesce((select jsonb_agg(jsonb_build_object('id',f.id,'title',f.title,'token',f.public_token,'isOpen',f.is_open) order by f.id) from public.claim_forms f join public.fanmade_forms ff on ff.form_id=f.id where ff.owner_id=p_owner_id),'[]'),
    'total',(select count(*) from public.fanmade_details d join public.products p on p.id=d.product_id left join public.works w on w.id=p.work_id where d.owner_id=p_owner_id and (v_query='' or position(lower(v_query) in lower(d.title||' '||d.craft||' '||coalesce(w.title_zh,'')))>0)),
    'products',coalesce((select jsonb_agg(x.item) from(select jsonb_build_object('id',p.id,'sku',p.sku,'title',d.title,'craft',d.craft,'ip',w.title_zh,'ipId',p.work_id,'stock',p.stock,'reserved',private.fanmade_reserved(p.id),'active',d.is_active,'imagePaths',p.image_paths,'updatedAt',p.updated_at,'videoStatus',j.status,'videoError',j.error,'listed',exists(select 1 from public.claim_form_products l where l.product_id=p.id and l.form_id=nullif(p_input->>'formId','')::bigint)) item
      from public.fanmade_details d join public.products p on p.id=d.product_id left join public.works w on w.id=p.work_id left join private.fanmade_video_jobs j on j.id=d.video_job_id
      where d.owner_id=p_owner_id and (v_query='' or position(lower(v_query) in lower(d.title||' '||d.craft||' '||coalesce(w.title_zh,'')))>0)
      order by p.created_at desc,p.id limit 24 offset (v_page-1)*24)x),'[]'),
    'legacy',coalesce((select jsonb_agg(x.item) from(select jsonb_build_object('id',p.id,'name',p.name,'stock',p.stock,'crafts',p.poster_crafts) item from public.products p where p.owner_id=p_owner_id and p.country='飯製' and p.inventory_kind='standard' order by p.created_at desc limit 100)x),'[]'));
 elsif p_action='price' then
   v_price:=(p_input->>'price')::numeric;
   if v_price is null or v_price<0 or v_price>9999999999.99 or v_price<>round(v_price,2) then raise exception '請填寫有效統一價格'; end if;
   insert into public.fanmade_settings(owner_id,unit_price) values(p_owner_id,v_price) on conflict(owner_id) do update set unit_price=excluded.unit_price,updated_at=now();
   return jsonb_build_object('saved',true);
 elsif p_action='create_form' then
   if v_price is null then raise exception '請先設定飯製統一售價'; end if;
   insert into public.claim_forms(owner_id,title,is_open,created_by) values(p_owner_id,btrim(p_input->>'title'),false,(select auth.uid())) returning id into v_form;
   insert into public.fanmade_forms values(v_form,p_owner_id);
   return jsonb_build_object('formId',v_form);
 elsif p_action='form' then
   v_form:=(p_input->>'formId')::bigint;
   if not exists(select 1 from public.fanmade_forms where form_id=v_form and owner_id=p_owner_id) then raise exception 'form not found'; end if;
   update public.claim_forms set title=btrim(p_input->>'title'),is_open=(p_input->>'isOpen')::boolean,updated_at=now() where id=v_form;
   return jsonb_build_object('saved',true);
 elsif p_action='batch' then
   if v_price is null then raise exception '請先設定飯製統一售價'; end if;
   v_batch:=(p_input->>'requestId')::uuid; v_payload:=p_input->'items';
   if v_batch is null or jsonb_typeof(v_payload) is distinct from 'array' or jsonb_array_length(v_payload) not between 1 and 50 then raise exception '每批限 1 至 50 件商品'; end if;
   perform pg_advisory_xact_lock(hashtextextended('fanmade:'||v_batch::text,0));
   select * into v_receipt from private.fanmade_batches where id=v_batch;
   if found then
     if v_receipt.owner_id<>p_owner_id or v_receipt.payload is distinct from v_payload then raise exception using errcode='22023',message='批次資料不一致，請沿用原批次確認'; end if;
     return jsonb_build_object('productIds',v_receipt.product_ids,'versions',(select jsonb_object_agg(id,updated_at) from public.products where id=any(v_receipt.product_ids)));
   end if;
   for v_item in select value from jsonb_array_elements(v_payload) loop
     if length(btrim(coalesce(v_item->>'ip',''))) not between 1 and 200 or length(btrim(coalesce(v_item->>'title',''))) not between 1 and 200 or length(btrim(coalesce(v_item->>'craft',''))) not between 1 and 100
       or length('🎨 '||btrim(v_item->>'ip')||'／'||btrim(v_item->>'title')||'｜'||btrim(v_item->>'craft'))>300
       or jsonb_typeof(v_item->'stock') is distinct from 'number' or (v_item->>'stock')::numeric<>trunc((v_item->>'stock')::numeric) or (v_item->>'stock')::integer not between 0 and 1000 then raise exception '請確認 IP、商品名稱、工藝與整數庫存，完整名稱最多 300 字'; end if;
     v_paths:=array(select jsonb_array_elements_text(v_item->'imagePaths'));
     -- Text batches may create a product first; the image is added later.
     if cardinality(v_paths)>0 and (cardinality(v_paths)<>2 or v_paths[1]!~'^[0-9a-f-]{36}/main\.webp$' or v_paths[2] is distinct from replace(v_paths[1],'/main.webp','/thumb.webp')) then raise exception '請先上傳完整商品圖片'; end if;
     if cardinality(v_paths)>0 and (select count(*) from storage.objects where bucket_id='product-images' and name=any(v_paths) and owner_id=(select auth.uid())::text)<>2 then raise exception '圖片不存在或無權使用'; end if;
     v_id:=public.create_inventory_product(p_name=>'🎨 '||btrim(v_item->>'ip')||'／'||btrim(v_item->>'title')||'｜'||btrim(v_item->>'craft'),p_work=>btrim(v_item->>'ip'),p_category=>'海報',p_country=>'飯製',p_source=>'',p_location=>'',p_stock=>0,p_price=>v_price,p_cost=>0,p_image_paths=>v_paths,p_poster_format=>'',p_poster_size=>'',p_poster_crafts=>array[btrim(v_item->>'craft')],p_identifying_features=>'',p_owner_id=>p_owner_id,p_description=>'');
     insert into public.fanmade_details(product_id,owner_id,title,craft) values(v_id,p_owner_id,btrim(v_item->>'title'),btrim(v_item->>'craft'));
     perform set_config('app.fanmade_stock_reason','飯製批次入庫',true);
     update public.products set inventory_kind='fanmade',stock=(v_item->>'stock')::integer,status=case when (v_item->>'stock')::integer>0 then 'in_stock'::public.product_status else 'packed'::public.product_status end where id=v_id;
     v_ids:=array_append(v_ids,v_id);
   end loop;
   insert into private.fanmade_batches(id,owner_id,payload,product_ids) values(v_batch,p_owner_id,v_payload,v_ids);
   return jsonb_build_object('productIds',v_ids,'versions',(select jsonb_object_agg(id,updated_at) from public.products where id=any(v_ids)));
 elsif p_action in ('stock','active','video','retry_video','edit','migrate','image') then
   v_id:=(p_input->>'productId')::uuid;
   select p.* into v_row from public.products p where id=v_id and owner_id=p_owner_id for update;
   if not found then raise exception 'product not found'; end if;
   if p_action='migrate' then
     if v_row.inventory_kind<>'standard' or v_row.country<>'飯製' or length(btrim(coalesce(p_input->>'craft',''))) not between 1 and 100 or v_price is null then raise exception '請確認舊飯製商品、單一工藝及統一價格'; end if;
     insert into public.fanmade_details(product_id,owner_id,title,craft) values(v_id,p_owner_id,left(v_row.name,200),btrim(p_input->>'craft'));
     perform set_config('app.fanmade_stock_reason','舊飯製整筆轉入，保留數量',true);
     delete from public.claim_form_products where product_id=v_id and form_id not in(select form_id from public.fanmade_forms where owner_id=p_owner_id);
     update public.products set inventory_kind='fanmade',price=v_price,preorder_item_name=null,name=left(name,190)||'｜'||btrim(p_input->>'craft'),poster_crafts=array[btrim(p_input->>'craft')] where id=v_id;
   else
     if v_row.inventory_kind<>'fanmade' then raise exception 'not a fanmade product'; end if;
     if p_input->>'updatedAt' is not null and (p_input->>'updatedAt')::timestamptz is distinct from v_row.updated_at then raise exception using errcode='22023',message='商品已被更新，請重新載入'; end if;
     if p_action='stock' then
       if jsonb_typeof(p_input->'stock') is distinct from 'number' or (p_input->>'stock')::numeric<>trunc((p_input->>'stock')::numeric) or (p_input->>'stock')::integer not between 0 and 1000 or length(btrim(coalesce(p_input->>'reason','')))=0 then raise exception '請填整數庫存及調整原因'; end if;
       perform set_config('app.fanmade_stock_reason',left(p_input->>'reason',200),true);
       update public.products set stock=(p_input->>'stock')::integer,updated_at=now() where id=v_id;
     elsif p_action='active' then
       update public.fanmade_details set is_active=(p_input->>'active')::boolean,updated_at=now() where product_id=v_id;
       update public.claim_form_products set is_enabled=(p_input->>'active')::boolean where product_id=v_id;
       update public.products set updated_at=now() where id=v_id;
     elsif p_action='edit' then
       if length(btrim(coalesce(p_input->>'title',''))) not between 1 and 200 or length(btrim(coalesce(p_input->>'craft',''))) not between 1 and 100 then raise exception '請填商品名稱與工藝'; end if;
       select title_zh into v_query from public.works where id=v_row.work_id;
       if length('🎨 '||coalesce(v_query,'未分類')||'／'||btrim(p_input->>'title')||'｜'||btrim(p_input->>'craft'))>300 then raise exception 'IP、名稱及工藝合計最多 300 字'; end if;
       update public.fanmade_details set title=btrim(p_input->>'title'),craft=btrim(p_input->>'craft'),updated_at=now() where product_id=v_id;
       update public.products set name='🎨 '||coalesce(v_query,'未分類')||'／'||btrim(p_input->>'title')||'｜'||btrim(p_input->>'craft'),poster_crafts=array[btrim(p_input->>'craft')],updated_at=now() where id=v_id;
     elsif p_action='image' then
       v_paths:=array(select jsonb_array_elements_text(p_input->'imagePaths'));
       if cardinality(v_paths)<>2 or v_paths[1]!~'^[0-9a-f-]{36}/main\.webp$' or v_paths[2] is distinct from replace(v_paths[1],'/main.webp','/thumb.webp') then raise exception '請先上傳完整商品圖片'; end if;
       if (select count(*) from storage.objects where bucket_id='product-images' and name=any(v_paths) and owner_id=(select auth.uid())::text)<>2 then raise exception '圖片不存在或無權使用'; end if;
       update public.products set image_paths=v_paths,updated_at=now() where id=v_id;
     elsif p_action='retry_video' then
       select to_jsonb(j.source_path) into v_item from private.fanmade_video_jobs j join public.fanmade_details d on d.video_job_id=j.id where d.product_id=v_id and j.status='failed';
       if not found then raise exception '沒有可重試的失敗影片'; end if;
       insert into private.fanmade_video_jobs(product_id,owner_id,source_path) values(v_id,p_owner_id,v_item#>>'{}') returning id into v_job;
       update public.fanmade_details set video_job_id=v_job,updated_at=now() where product_id=v_id;
       update public.products set updated_at=now() where id=v_id;
     elsif p_action='video' then
       if not exists(select 1 from storage.objects where bucket_id='fanmade-video-originals' and name=p_input->>'sourcePath' and split_part(name,'/',1)=p_owner_id::text and owner_id=(select auth.uid())::text) then raise exception '請先上傳自己的商品實拍影片'; end if;
       insert into private.fanmade_video_jobs(product_id,owner_id,source_path) values(v_id,p_owner_id,p_input->>'sourcePath') returning id into v_job;
       update public.fanmade_details set video_job_id=v_job,updated_at=now() where product_id=v_id;
       update public.products set updated_at=now() where id=v_id;
     end if;
   end if;
   return jsonb_build_object('saved',true);
 elsif p_action in ('publish','publish_ip') then
   v_form:=(p_input->>'formId')::bigint;
   if not exists(select 1 from public.fanmade_forms where form_id=v_form and owner_id=p_owner_id) then raise exception 'form not found'; end if;
   if p_action='publish_ip' then
     select coalesce(jsonb_agg(p.id),'[]') into v_payload from public.products p join public.fanmade_details d on d.product_id=p.id where p.work_id=(p_input->>'ipId')::uuid and p.owner_id=p_owner_id and d.is_active;
   else v_payload:=p_input->'productIds'; end if;
   if jsonb_array_length(v_payload) not between 1 and 1000 then raise exception '請選 1 至 1000 件商品'; end if;
   for v_id in select value::uuid from jsonb_array_elements_text(v_payload) loop
     if not exists(select 1 from public.fanmade_details where product_id=v_id and owner_id=p_owner_id and is_active) then raise exception '商品不屬於庫藏或已停用'; end if;
     if coalesce((p_input->>'remove')::boolean,false) then delete from public.claim_form_products where form_id=v_form and product_id=v_id;
     else insert into public.claim_form_products(form_id,product_id,display_name,unit_price,max_quantity_per_customer,is_enabled)
       select v_form,p.id,p.name,v_price,99,true from public.products p where p.id=v_id
       on conflict(form_id,product_id) do update set unit_price=excluded.unit_price,is_enabled=true;
     end if;
   end loop;
   return jsonb_build_object('saved',true);
 else raise exception 'unknown action'; end if;
end $$;
revoke all on function public.manage_fanmade(uuid,text,jsonb) from public,anon;
grant execute on function public.manage_fanmade(uuid,text,jsonb) to authenticated;
