-- REVIEW ONLY: apply separately after the owner has backed up the live project.
begin;

grant delete on public.bookings to authenticated;

create policy admin_bookings_delete
  on public.bookings
  for delete
  to authenticated
  using (
    (select auth.jwt()->'app_metadata'->>'role') = 'admin'
    and status = 'cancelled'
  );

commit;
