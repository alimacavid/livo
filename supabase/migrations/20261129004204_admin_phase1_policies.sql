begin;
-- Existing RLS stays enabled. No policy grants access to My LIVO login secrets.
grant select on public.bookings, public.customers, public.places to authenticated;
grant update on public.bookings to authenticated;
create policy admin_bookings_select on public.bookings for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_bookings_update on public.bookings for update to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_customers_select on public.customers for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_places_select on public.places for select to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
