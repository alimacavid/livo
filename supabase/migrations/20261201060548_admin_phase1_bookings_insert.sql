begin;

grant insert on public.bookings to authenticated;

create policy admin_bookings_insert
  on public.bookings
  for insert
  to authenticated
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');

commit;
