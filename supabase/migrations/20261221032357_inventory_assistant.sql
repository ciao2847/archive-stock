-- Search visible, unmerged posters only.
begin;
create schema if not exists extensions;
create extension if not exists vector with schema extensions;
set local search_path = public, extensions;
grant usage on schema extensions to authenticated;

create function private.rag_allowed(target uuid) returns boolean
language sql stable security invoker set search_path='' as $$
  select auth.uid() is not null and
    not coalesce((auth.jwt()->>'is_anonymous')::boolean,false) and
    exists(select 1 from public.inventory_databases d where d.id=target) and
    (public.my_role()='admin' or
      (target=private.current_inventory_owner_id() and exists(
        select 1 from public.inventory_database_members m
        where m.inventory_id=target and m.user_id=auth.uid())))
$$;
revoke all on function private.rag_allowed(uuid) from public,anon;
grant execute on function private.rag_allowed(uuid) to authenticated;

create function private.rag_field(v text) returns text language sql immutable as $$
  select coalesce(nullif(btrim(v),''),'待確認')
$$;
create view private.rag_live with (security_invoker=true) as
select owner_id inventory_id,'product' kind,id::text original_id, nullif(btrim(sku),'') sku,
  concat_ws(' · ',nullif(name,''),nullif(style_name,'')) title,
  concat_ws(chr(10),'商品：'||private.rag_field(name),'SKU：'||private.rag_field(sku),
    '預購款：'||private.rag_field(preorder_item_name),'款式：'||private.rag_field(style_name),
    '國家：'||private.rag_field(country),'工藝：'||private.rag_field(array_to_string(poster_crafts,'、')),
    '尺寸：'||private.rag_field(poster_size)) body
from public.products
where category = '海報' and merged_into_product_id is null
  and private.rag_allowed(owner_id);

create table private.rag_vectors (
  inventory_id uuid references public.inventory_databases on delete cascade,
  kind text, original_id text, model text, content_version text not null,
  embedding extensions.vector(384) not null,
  primary key(inventory_id,kind,original_id,model)
);
alter table private.rag_vectors enable row level security;
create view private.rag_documents with (security_invoker=true) as
select *,encode(sha256(convert_to(title||chr(10)||body,'UTF8')),'hex') content_version
from private.rag_live;
create policy read_current_vectors on private.rag_vectors for select to authenticated
using (exists(select 1 from private.rag_documents d where
 (d.inventory_id,d.kind,d.original_id,d.content_version)=
 (rag_vectors.inventory_id,rag_vectors.kind,rag_vectors.original_id,rag_vectors.content_version)));

revoke all on private.rag_vectors,private.rag_live,private.rag_documents from public,anon,authenticated;
grant select on private.rag_vectors,private.rag_live,private.rag_documents to authenticated;

create function public.rag_search(target uuid,tokens text[],revision text default null,
  q extensions.vector default null)
returns table(kind text,original_id text,sku text,title text,body text,semantic boolean)
language sql stable security invoker set search_path='' as $$
  with permitted as materialized (
    select d.* from private.rag_documents d
    where private.rag_allowed(target) and d.inventory_id=target
  ), ranked as (
    select d.*, (select count(*) from unnest(tokens) t
      where t<>'' and strpos(lower(d.title||' '||regexp_replace(d.body,'^[^：]*：','', 'gn')),t)>0) hits,
      1-(v.embedding operator(extensions.<=>) q) similarity
    from permitted d left join private.rag_vectors v
    on (v.inventory_id,v.kind,v.original_id,v.content_version,v.model)=
       (d.inventory_id,d.kind,d.original_id,d.content_version,revision)
  )
  select r.kind,r.original_id,r.sku,r.title,r.body,similarity is not null from ranked r
  where (hits>least(cardinality(tokens)*0.25,2.9) or similarity>=0.85)
    and not exists (
      select 1 from unnest(tokens) code
      where code ~ '^[a-z]+[0-9]+$' and not (lower(r.title||' '||r.body) ~ ('(^|[^a-z0-9])'||code||'([^a-z0-9]|$)'))
    )
  order by hits+coalesce(similarity,0) desc,r.title,r.sku nulls last,r.original_id limit 20
$$;
revoke all on function public.rag_search(uuid,text[],text,extensions.vector) from public,anon;
grant execute on function public.rag_search(uuid,text[],text,extensions.vector) to authenticated;
commit;
