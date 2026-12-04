# Admin bookings cleanup

Branch: `admin-bookings-cleanup` (from main). Review only; no merge or live SQL execution.

Past bookings include cancelled bookings as well as other statuses. Each has Remove in its options menu and on its detail page. Bulk selection only removes the shown Past bookings. Single and bulk removal require a modal confirmation and exact `DELETE`; removal calls only the filtered database DELETE path, never cancellation notifications. Current and future bookings still require cancellation first. Vancouver today is checked again at removal time. Bulk requests are limited to 100 explicit IDs per batch; partial failures report the number removed and refresh the list.

Every booking tab has Newest first / Oldest first. Preferences are stored independently per tab in this browser. Upcoming defaults to oldest visit date (soonest first); Past and Cancelled default to newest visit date; Quote requests default to newest creation date.

## Migration for Claude

`supabase/migrations/20261204171129_admin_past_booking_removal.sql`

The policy must be reviewed and applied separately before non-cancelled past removals work against live data. No booking rows are changed by the migration.

```sql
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
```

## Validation

- Production build; 75 Node unit tests.
- Isolated Postgres policy test: past every status; today/future cancelled only; non-admin, user_metadata spoof and anonymous denied.
- Actual REST client with intercepted Auth/database responses: 102 synthetic bookings deleted in ID-filtered batches of 100 + 2, with a past-date filter and zero notification requests.
- Fixture UI at 1440px / 390px: sorting and persistence, all-status Past, selection, cancelled confirmation, exact DELETE validation, bulk removal, past detail removal, upcoming protection, no page errors or external requests; zero axe WCAG 2.2 AA violations and no horizontal overflow.
- Existing non-demo nullable-record list and cancellation-notification regression tests use intercepted requests only.

No real booking was removed or changed, and no customer notification was sent.
