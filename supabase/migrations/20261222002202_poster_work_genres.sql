-- Work genres (動漫、電影…) labelled by AI ahead of time; used only inside poster search.
-- Requires 20261221153123. Additive; replaces search_poster_inventory with the same signature.
begin;

-- Private schema is not exposed through the API: users never see or edit these labels.
create table private.work_genres (
  work_id uuid primary key references public.works(id) on delete cascade,
  genre text not null check (genre in ('anime','movie','drama','other')),
  source text not null default 'ai' check (source in ('ai','manual')),
  model text,
  labeled_at timestamptz not null default now()
);
alter table private.work_genres enable row level security;
create policy work_genres_read on private.work_genres for select to authenticated using (true);
revoke all on private.work_genres from public, anon, authenticated;
grant select on private.work_genres to authenticated;

-- Labelling script only (service role): works used by posters that still need a genre.
create function public.poster_works_without_genre(relabel boolean default false)
returns table(id uuid, title_zh text, title_en text, title_ja text, title_ko text)
language sql stable security definer set search_path = '' as $$
  select w.id, w.title_zh, w.title_en, w.title_ja, w.title_ko
  from public.works w
  where exists (select from public.products p
                where p.work_id=w.id and p.category='海報' and p.merged_into_product_id is null)
    and (relabel or not exists (select from private.work_genres g where g.work_id=w.id))
  order by w.title_zh, w.id
$$;
revoke all on function public.poster_works_without_genre(boolean) from public, anon, authenticated;
grant execute on function public.poster_works_without_genre(boolean) to service_role;

-- Labelling script only: upsert [{"work_id": uuid, "genre": text}]. Manual labels are never overwritten.
create function public.save_work_genres(labels jsonb, label_model text)
returns integer
language plpgsql volatile security definer set search_path = '' as $$
declare
  saved integer;
begin
  if jsonb_typeof(labels) is distinct from 'array' then
    raise invalid_parameter_value using message = 'labels must be an array';
  end if;
  insert into private.work_genres(work_id, genre, source, model)
  select (l->>'work_id')::uuid, l->>'genre', 'ai', label_model
  from jsonb_array_elements(labels) l
  on conflict (work_id) do update
    set genre=excluded.genre, model=excluded.model, labeled_at=now()
    where private.work_genres.source='ai';
  get diagnostics saved = row_count;
  return saved;
end;
$$;
revoke all on function public.save_work_genres(jsonb, text) from public, anon, authenticated;
grant execute on function public.save_work_genres(jsonb, text) to service_role;

create or replace function public.search_poster_inventory(
  target uuid, filters jsonb, keywords text[], intent text
) returns jsonb
language plpgsql stable security invoker set search_path = ''
as $$
declare
  result jsonb;
begin
  if private.rag_allowed(target) is not true
     or coalesce(public.my_role()::text, '') not in ('staff','admin') then
    raise insufficient_privilege using message = 'Inventory access denied';
  end if;

  if intent is null or intent not in ('search','count_products','sum_stock',
      'availability','list_versions','list_crafts','group_by_origin')
    or jsonb_typeof(filters) is distinct from 'object'
    or keywords is null or cardinality(keywords)>32 or array_ndims(keywords)>1
    or exists (select from unnest(keywords) k where k is null or length(btrim(k)) not between 1 and 500)
    or exists (select from jsonb_each(filters) f
      where f.key not in ('country','size','sku','craft','originType','stockStatus','missing','genre')
        or jsonb_typeof(f.value)<>'string' or length(btrim(filters->>f.key)) not between 1 and 500)
    or filters->>'originType' not in ('fanmade','official','unknown')
    or filters->>'stockStatus' not in ('in_stock','out_of_stock')
    or filters->>'missing' not in ('size','craft')
    or filters->>'genre' not in ('anime','movie','drama','other') then
    raise invalid_parameter_value using message = 'Invalid poster search';
  end if;

  -- One row per product PK. Never join storage allocations, reservations or orders.
  with eligible as materialized (
    select p.id, p.stock, p.name, p.style_name, nullif(btrim(p.sku),'') sku,
      p.preorder_item_name, nullif(btrim(p.poster_size),'') size,
      case when btrim(p.country) not in ('飯製','飯制') then nullif(btrim(p.country),'') end country,
      array(select btrim(c) from unnest(p.poster_crafts) c where btrim(c)<>'') crafts,
      -- Keyword haystack; style_name||name too, so 電話亭蕾潔 matches 蕾潔 + 電話亭.
      -- Work titles too, so a question can name the work in any language.
      private.poster_norm(concat_ws(chr(10),p.name,p.style_name,p.name||p.style_name,p.style_name||p.name,
        p.sku,p.preorder_item_name,p.country,p.poster_size,array_to_string(p.poster_crafts,chr(10)),
        w.title_zh,w.title_en,w.title_ja,w.title_ko)) haystack,
      g.genre,
      case when p.inventory_kind='fanmade' or btrim(p.country) in ('飯製','飯制')
        or exists (select from public.fanmade_details f
                   where f.owner_id=target and f.product_id=p.id) then 'fanmade'
        when exists (select from private.verified_official_posters v
                     where v.owner_id=target and v.id=p.id) then 'official'
        else 'unknown' end origin
    from public.products p
    left join public.works w on w.id=p.work_id
    left join private.work_genres g on g.work_id=p.work_id
    where p.owner_id=target and p.category='海報' and p.merged_into_product_id is null
  ), matches as materialized (
    select e.*, concat_ws(' · ',nullif(name,''),nullif(style_name,'')) title,
      case when private.poster_norm(sku)=any(keywords) then 2
        when private.poster_norm(name)=any(keywords) then 1 else 0 end score
    from eligible e
    where (not filters ? 'originType' or origin=filters->>'originType')
      and (not filters ? 'genre' or genre=filters->>'genre')
      and (not filters ? 'country' or private.poster_norm(country)=private.poster_norm(filters->>'country'))
      and (not filters ? 'size' or private.poster_norm(size)=private.poster_norm(filters->>'size'))
      and (not filters ? 'sku' or private.poster_norm(sku)=private.poster_norm(filters->>'sku'))
      and (not filters ? 'craft' or private.poster_norm(filters->>'craft')=any(
        array(select private.poster_norm(c) from unnest(crafts) c)))
      and case filters->>'stockStatus' when 'in_stock' then stock>0
          when 'out_of_stock' then stock=0 else true end
      and case filters->>'missing' when 'size' then size is null
          when 'craft' then cardinality(crafts)=0 else true end
      and not exists (
        select from unnest(keywords) k where strpos(haystack,private.poster_norm(k))=0
      )
  ), page as (
    select * from matches order by score desc,title,sku nulls last,id limit 20
  ), groups as (
    select origin,count(*) n,sum(stock) units from matches group by origin
  )
  select jsonb_build_object(
    'hasOfficialEvidence',exists(select from eligible where origin='official'),
    'hasGenreLabels',exists(select from eligible where genre is not null),
    'totalProducts',count(*),'totalStock',coalesce(sum(stock),0),
    'groups',case when intent='group_by_origin' then (
      select jsonb_object_agg(origin,jsonb_build_object('totalProducts',n,'totalStock',units)) from groups
    ) end,
    'crafts',case when intent='list_crafts' then (
      -- 無工藝 is a value, not a craft to list.
      select array_agg(distinct c order by c) from matches m cross join lateral unnest(m.crafts) c
      where c<>'無工藝'
    ) end,
    'missingCraftProducts',count(*) filter (where cardinality(crafts)=0),
    'cards',coalesce((select jsonb_agg(jsonb_build_object(
      'title',title,'sku',sku,'stock',stock,
      'text',concat_ws(chr(10),'商品：'||private.rag_field(name),
        '款式：'||private.rag_field(style_name),'預購款：'||private.rag_field(preorder_item_name),
        '國家：'||private.rag_field(country),'工藝：'||private.rag_field(array_to_string(crafts,'、')),
        '尺寸：'||private.rag_field(size),'來源：'||case origin when 'fanmade' then '飯製'
          when 'official' then '官方' else '未確認' end)
      ) order by score desc,title,sku nulls last,id) from page),'[]'::jsonb)
  ) into result from matches;
  return result;
end;
$$;

commit;
