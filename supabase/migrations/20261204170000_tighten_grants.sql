-- Least privilege. The catalog views carried Postgres' default full grants.
-- They are security_invoker, so the base tables' column grants and RLS already
-- blocked writes, but the views themselves should say read-only too.
revoke all on public.catalog_products, public.catalog_courses, public.catalog_modules
  from public, anon, authenticated;
grant select on public.catalog_products, public.catalog_courses, public.catalog_modules
  to anon, authenticated;

-- Trigger function: nothing should call it through the API.
revoke all on function public.handle_new_user() from public, anon, authenticated;

-- A bundle's contents are public only while the bundle itself is on sale.
drop policy if exists "bundle_items_public_read" on public.bundle_items;
create policy "bundle_items_public_read" on public.bundle_items
  for select to anon, authenticated using (
    exists (select 1 from public.products p where p.id = bundle_items.bundle_product_id and p.active = true)
  );
