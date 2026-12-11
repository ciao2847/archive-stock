begin;

-- Listing names are a projection of the product master, including legacy products.
-- Keep the column for existing RPCs and order creation, but never accept a second
-- independently editable name. Invoker security preserves the existing RLS rules.
create or replace function private.enforce_preorder_listing_name()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  select product.name into strict new.display_name
  from public.products product
  where product.id = new.product_id
  for share;
  return new;
end;
$$;
revoke all on function private.enforce_preorder_listing_name() from public, anon;

drop trigger if exists enforce_preorder_listing_name on public.claim_form_products;
create trigger enforce_preorder_listing_name
before insert or update of display_name, product_id on public.claim_form_products
for each row execute function private.enforce_preorder_listing_name();

create or replace function private.sync_preorder_listing_names()
returns trigger
language plpgsql
security invoker
set search_path = ''
as $$
begin
  update public.claim_form_products
  set display_name = new.name
  where product_id = new.id
    and display_name is distinct from new.name;
  return new;
end;
$$;
revoke all on function private.sync_preorder_listing_names() from public, anon;

drop trigger if exists sync_preorder_listing_names on public.products;
create trigger sync_preorder_listing_names
  after update of name on public.products
  for each row when (new.name is distinct from old.name)
  execute function private.sync_preorder_listing_names();

-- Retain former custom labels for reference before unifying existing listings.
-- This column is archival only: no reads or writes use it as a product name.
alter table public.claim_form_products add column legacy_display_name text;
update public.claim_form_products listing
set legacy_display_name = listing.display_name,
    display_name = product.name
from public.products product
where product.id = listing.product_id
  and listing.display_name is distinct from product.name;

-- claim_submission_items / order_items retain their historical name snapshots.
notify pgrst, 'reload schema';
commit;
