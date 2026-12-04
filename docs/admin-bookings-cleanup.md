# Admin booking archive and cleanup

PR #39 / branch `admin-bookings-cleanup`. Review only; no merge and no live SQL execution.

## Final behavior

- Archive is the primary action for past or cancelled bookings on lists and booking details. Past and Cancelled support bulk archive. Only `archived_at` changes; price, payment, status, customer and assignment history remain stored.
- Archived records are excluded from Upcoming, Past, Cancelled, Quote requests, attention/revenue/Today totals, booking-derived CRM contacts, and CRM request/spending history. Saved customer accounts are preserved.
- The new Archive tab supports search (customer, phone/email, service, date, address, status), existing date/service/payment filters, independently remembered sorting, single/bulk Restore and Export CSV.
- Restore clears `archived_at`, keeps status/payment unchanged and returns records to their appropriate tabs. Archive/Restore call only filtered table updates, never cancellation or notification functions.
- CSV exports the currently searched/filtered/sorted Archive rows: date, customer, service, total, status, paid. Numeric totals are unformatted; paid = Paid/Unpaid/Unknown. UTF-8 BOM and CSV escaping support spreadsheet import; formula-like text is neutralized.
- Permanent deletion remains secondary in More, for eligible past or cancelled records only, with exact DELETE typing and: "Only for test bookings. Real jobs should be archived (keep 6 years)." Bulk deletion is also under More. No automatic purge was added.
- Upcoming non-cancelled bookings cannot be archived or deleted. Existing cancellation notification consent remains unchanged.
- Single/bulk updates use explicit booking IDs and 100-row batches. Eligibility filters are rechecked and partial failures report the count changed.

## Review-only migrations

New: `supabase/migrations/20261204173210_admin_booking_archive.sql` (full SQL below). This adds the nullable timestamp and an admin-only archive/restore guard, with server-side archive eligibility. The assignment trigger is restricted to its existing scheduling fields so archive-only updates cannot recalculate historical session lengths; scheduling changes still use the same assignment function. Existing UPDATE RLS remains unchanged.

PR #39 also retains the original review-only DELETE policy migration: `supabase/migrations/20261204171129_admin_past_booking_removal.sql`.

Claude must review/apply the required migrations separately. Archive/Restore against live data requires the new column. Nothing was applied by Codex.

```sql
-- REVIEW ONLY: Claude applies separately. Keeps all existing booking records.
begin;
alter table public.bookings add column archived_at timestamptz;
comment on column public.bookings.archived_at is 'Admin archive timestamp. NULL means active; archive preserves history and sends no notifications.';

-- Archive-only updates must not recalculate historical team/session fields.
drop trigger enforce_team_assignment on public.bookings;
create trigger enforce_team_assignment
  before insert or update of team_id, session, visit_time, scheduled_start_at,
    visit_date, admin_service_id, session_length, division, sub_service, items,
    kind, status, crew_lead_id
  on public.bookings for each row execute function private.enforce_team_assignment();

create function private.enforce_booking_archive() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.archived_at is not distinct from old.archived_at then return new; end if;
  elsif new.archived_at is null then
    return new;
  end if;
  if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Admin session required to archive or restore bookings.';
  end if;
  if new.archived_at is not null then
    if new.status is distinct from 'cancelled'
       and (new.visit_date is null or new.visit_date >= (now() at time zone 'America/Vancouver')::date) then
      raise exception 'Only past or cancelled bookings can be archived.';
    end if;
    new.archived_at := now();
  end if;
  return new;
end $$;
revoke all on function private.enforce_booking_archive() from public, anon, authenticated;
create trigger enforce_booking_archive before insert or update of archived_at
  on public.bookings for each row execute function private.enforce_booking_archive();
-- Existing admin-only UPDATE RLS stays in place. No new public permissions.
commit;

```

## Validation

- Production build; 77 Node unit tests, including archive exclusion/restore, CSV escaping and formula protection.
- Isolated Postgres executes the new migration: real authenticated-role archive/restore, past/cancelled eligibility, staff/user_metadata spoof rejection, ordinary inserts preserved, archive-only updates skip assignment recalculation. Existing DELETE RLS tests remain isolated.
- Real client REST path with intercepted Auth/database responses: 102 synthetic bookings archived and restored in explicit-ID batches of 100 + 2; only archived_at patched; zero cancellation, email or SMS calls.
- Desktop 1440px and phone 390px session fixtures: single/bulk archive and restore, unchanged history, search, remembered sort, filtered CSV download, secondary typed deletion warning, no horizontal overflow, zero WCAG 2.2 AA axe violations.
- Permanent-deletion and cancellation-notification regressions remain covered with isolated/intercepted data.
- Screenshots are fixture data; never live customer records. No live data writes or messages.
