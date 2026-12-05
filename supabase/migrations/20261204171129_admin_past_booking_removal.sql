-- REVIEW ONLY: Claude applies this migration separately. No booking rows are changed.
begin;
alter policy admin_bookings_delete
  on public.bookings
  to authenticated
  using (
    (select auth.jwt()->'app_metadata'->>'role') = 'admin'
    and (
      status = 'cancelled'
      or visit_date < (now() at time zone 'America/Vancouver')::date
    )
  );
commit;
