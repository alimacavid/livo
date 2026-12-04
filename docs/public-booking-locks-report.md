# Step B1: public booking session locks

Branch: `public-booking-locks`, from main `31b9563`. No merge, live SQL, Edge deploy, or live customer/booking/lock writes.

## Behaviour

- Public availability calls `public_session_availability` with the exact catalogue service ID. Its only result columns are date, session, available. Neither notes nor teams, counts or reasons are returned. B1 checks past dates in Vancouver, global locks and matching service locks; it does not introduce team-based capacity.
- Three public sessions: Morning 8:00–10:30, Midday 11:00–2:00, Afternoon 2:30–5:00. Standard Turnover maps to Midday and Late Turnover to Afternoon. Early is removed from new choices; historical mapping and old booking reads remain intact.
- Office/restaurant quote requests also use the three session choices; they remain preferred times confirmed with the quote.
- Unavailable sessions are disabled with only “Unavailable”. A day is disabled when none of its offered sessions is available (Airbnb offers Midday/Afternoon only).
- Cache keys include service and month. Availability is re-checked on submit. A server conflict returns to date selection with the exact friendly message and retains all customer/service answers.
- The INSERT-only database guard excludes admins and uses canonical division/sub-service and the submitted window, preventing a conflicting supplied ID/session from bypassing a lock. Existing rows are untouched. Its advisory lock matches the existing admin lock functions.
- No prices, address fields or fee calculations changed.

## Review and rollout dependencies

Claude must review/apply `supabase/migrations/20261204094000_public_booking_session_locks.sql` before real RPC checks can work. This task did not apply it.

`supabase/functions/send-booking-confirmation/index.ts` also has a minimal review-only update: replace the obsolete slot-capacity preflight with the new RPC and pass database lock conflicts through as HTTP 409 with the requested message. It was not deployed. Claude must deploy the reviewed function with the migration before this branch goes live. Otherwise the old function still checks the old RPC and hides the new database error behind its generic save error.

The preview's booking sends remain simulated by the existing TEST mode. Preview screenshots/tests use isolated browser-only admin fixtures; this is not a live database end-to-end acceptance test. Normal preview availability fails closed until the new RPC exists. No live test locks were created, because the unapplied server components cannot support the requested live forced-submit check yet.

## Files

- `src/data/services.ts`: session hours/choices and Airbnb FAQ wording only.
- `src/lib/public-sessions.ts`: public window mapping, Vancouver date and conflict message.
- `src/lib/api.ts`: service-scoped RPC and browser-only fixture availability.
- `src/pages/book.astro`: date/session availability, service cache and submit recovery.
- `supabase/functions/send-booking-confirmation/index.ts`: review-only preflight/conflict adaptation.
- New migration below; three new public-lock test files and updated isolated public/Edge tests.

## Verification

- Production Astro build passes; all generated HTML pages return HTTP 200.
- 73 Node unit tests and 8 mocked Deno Edge tests pass; no provider or database writes.
- `tests/public-session-locks.sql.cjs`: executes the actual migration in isolated Postgres WASM (`@electric-sql/pglite@0.6.1`, installed outside the repository). Tests public three-column output, 62-day boundary, invalid input, past dates, global/service/team lock scopes, anon/authenticated RPC permissions, hidden notes, actual forced anon/service-role INSERT rejection, admin exemption, unlock, canonical ID/window protection, and existing old Evening row unchanged.
- `tests/public-session-locks.browser.cjs`: admin fixture UI locks a future session and whole day, public picker disables both appropriately, private note absent, other service/Airbnb choices remain open, admin unlock restores availability. Desktop 1280 and phone 390; axe WCAG 2.2 AA zero and no horizontal overflow.
- `tests/admin-phase2.public.browser.cjs`: production-host bundle with all network mocked; RPC failure/retry, private-field stripping, fresh submit check, raced server 409 and customer answers retained.
- Airbnb page FAQ checked at desktop/phone with axe and no overflow.

## Full migration SQL (review only)

```sql
-- REVIEW ONLY. Claude reviews/applies. No existing booking rows are changed.
begin;

create function public.public_session_availability(p_service text, p_from date, p_to date)
returns table(date date, session text, available boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 61 then
  raise exception 'Choose a date range of one to 62 days';
 end if;
 if p_service is null or not exists(select 1 from public.admin_services s where s.id=p_service) then
  raise exception 'Choose a valid service';
 end if;
 return query
 select p_from + d.offset_days, s.name,
  p_from + d.offset_days >= (now() at time zone 'America/Vancouver')::date
  and not exists (
   select 1 from public.session_blocks b
   where b.date=p_from + d.offset_days and b.session=s.name and b.blocked
    and (b.scope='all' or b.service_id=p_service)
  )
 from pg_catalog.generate_series(0,p_to-p_from) as d(offset_days)
 cross join (values ('Morning'::text),('Midday'::text),('Afternoon'::text)) as s(name)
 order by 1,case s.name when 'Morning' then 1 when 'Midday' then 2 else 3 end;
end $$;
revoke all on function public.public_session_availability(text,date,date) from public;
grant execute on function public.public_session_availability(text,date,date) to anon,authenticated,service_role;

create function private.enforce_public_session_locks() returns trigger
language plpgsql security definer set search_path='' as $$
declare chosen_session text; chosen_service text;
begin
 if (select auth.jwt()->'app_metadata'->>'role')='admin' then return new; end if;
 -- Use the submitted window, not a caller-supplied session that could bypass a lock.
 chosen_session:=private.window_session(new.visit_time);
 -- Canonical division/sub-service takes precedence over a conflicting supplied ID.
 select s.id into chosen_service from public.admin_services s
  where s.division=new.division and s.slug=new.sub_service;
 chosen_service:=coalesce(chosen_service,private.job_service(new));
 -- Serialize inserts against the existing admin lock/unlock functions.
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if new.visit_date < (now() at time zone 'America/Vancouver')::date
  or (new.admin_service_id is not null and new.admin_service_id is distinct from chosen_service)
  or (new.session is not null and new.session is distinct from chosen_session)
  or (new.kind='booking' and (new.visit_date is null or chosen_session is null))
  or exists(select 1 from public.session_blocks b where b.date=new.visit_date
   and b.session=chosen_session and b.blocked
   and (b.scope='all' or b.service_id=chosen_service)) then
  raise exception using errcode='P0001',message='That time is no longer available. Please choose another.';
 end if;
 return new;
end $$;
revoke all on function private.enforce_public_session_locks() from public,anon,authenticated;
-- INSERT only: existing bookings and all admin inserts retain their current behaviour.
create trigger enforce_public_session_locks before insert on public.bookings
 for each row execute function private.enforce_public_session_locks();
commit;
```
