# PR #34: Bulk lock rework

## Schedule workflow
The toolbar now has one Bulk lock button. The panel includes:
- From/To, capped at six calendar months; This week, Next week, This month and Next month presets.
- Mon–Sun (all selected initially), and Morning/Midday/Afternoon selections.
- Grouped service checkboxes, All services, group toggles, partial-selection states, individual choices and a live selected-service count.
- An admin-only private note, and Lock/Unlock actions.

Each action opens a Confirm/Cancel preview: selected date/session pairs × selected services, plus the number of distinct selected dates already containing bookings. No writes happen before Confirm. Cancel preserves the form and does not write. Booking records stay booked and unchanged.

Saving batches dates in groups of at most seven per service scope, with progress feedback. All-services Lock uses the global scope. All-services Unlock clears global locks and existing service-specific locks in the selected dates/sessions. Individual-service Unlock removes that scope; broader global/team locks can still apply. Per-team locks keep their independent scope.

Quick per-cell Lock/Unlock remains. Clicking a day name opens the same Bulk lock panel for that date. Past lock/unlock controls are disabled in Week, Month and Day; date pickers have Vancouver minimums, presets exclude past days, and save methods revalidate dates (including after midnight).

Batch writes are sequential existing RPC calls, not one transaction. On failure, the UI reports completed batches and tells the admin to reload before retrying.

## Service source and status
Home Renovations & New Builds is defined in src/data/services.ts under construction-cleaning, slug post-construction-cleaning, and is not marked draft. src/lib/admin/roster-catalog.ts builds the UI list from that catalogue, excluding draft entries.

Read-only live verification found admin_services ID construction-cleaning/post-construction-cleaning with that same name and session_length=1. admin_services has no active column. It is currently offered/included in the admin catalogue; no service was renamed, deleted or disabled.

## Wording and appearance
Singular/plural labels now include 1 unpaid job, 1 team working and 1 session. The Today Needs attention box is red only for nonzero rendered attention rows; its zero-count All clear state is green.

## SQL review
The earlier service-lock schema/RPC are now present in live Supabase (verified read-only), so 20261204083500_admin_service_session_locks.sql is unchanged.

New review-only file: supabase/migrations/20261204090000_admin_lock_past_date_guards.sql.
It adds Vancouver past-date rejection to the existing global/team and service-lock RPCs, retaining admin JWT checks, grants, RLS and existing lock semantics. It is NOT APPLIED. UI/save guards work now; server guards require Claude's review/application. No new bulk RPC is needed because the client batches existing calls.

Public booking and Edge Functions remain unchanged; public enforcement remains the separately documented Step B.

## Files
- src/lib/admin/bulk-lock.ts
- src/lib/admin/roster-ui.ts
- src/lib/admin/roster-data.ts
- src/lib/admin/app.ts
- src/styles/admin.css
- supabase/migrations/20261204090000_admin_lock_past_date_guards.sql
- tests/admin-bulk-lock.test.ts
- tests/admin-session-locks.browser.cjs
- tests/admin-attention.browser.cjs

## Validation
Production build and 70 Node unit tests pass. Isolated 1440/390px fixture tests verify presets, weekday filtering, group/individual counts, private notes, preview counts, Cancel/no writes, Confirm, seven-date batching, all-services Unlock, quick-cell unlock, past-date controls/save rejection, six-month cap, singular wording and unchanged booking records. Today tests cover empty/unpaid/quotes/mixed states at 1280/390px, including green All clear and singular unpaid wording. The broad 31-page admin regression passes. Zero checked WCAG AA violations and no horizontal overflow. No live data writes; no SQL applied.

Fixture screenshots outside Git:
- ../bulk-lock-panel-1440.png / ../bulk-lock-panel-390.png
- ../bulk-lock-preview-1440.png / ../bulk-lock-preview-390.png
- ../attention-all-clear-1280.png / ../attention-all-clear-390.png

Preview: https://deploy-preview-34--darling-marigold-ff0def.netlify.app/admin/schedule/

## Full review SQL

```sql
-- REVIEW ONLY. Claude reviews/applies after 20261204083500. Do not apply in this task.
begin;
create or replace function public.admin_set_service_session_blocks(
 p_dates date[],p_sessions text[],p_service text,p_blocked boolean,p_note text default null
) returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 if p_dates is null or cardinality(p_dates) not between 1 and 7 or array_position(p_dates,null) is not null then
  raise exception 'Choose one to seven dates'; end if;
 if p_sessions is null or cardinality(p_sessions) not between 1 and 3
  or array_position(p_sessions,null) is not null
  or not p_sessions <@ array['Morning','Midday','Afternoon'] then raise exception 'Choose current sessions'; end if;
 if p_service is null or not exists(select 1 from public.admin_services where id=p_service) then
  raise exception 'Choose a valid service'; end if;
 if p_blocked is null then raise exception 'Choose Lock or Unlock'; end if;
 if length(p_note)>50000 then raise exception 'Private note is too long'; end if;
 if exists(select 1 from unnest(p_dates) d where d < (now() at time zone 'America/Vancouver')::date) then
  raise exception 'Past dates cannot be locked or unlocked (Vancouver time)'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,service_id,session,blocked,internal_note)
 select d,'service:'||p_service,null,p_service,s,p_blocked,coalesce(p_note,'')
 from (select distinct unnest(p_dates) d) dates cross join (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,
  internal_note=coalesce(p_note,public.session_blocks.internal_note);
 -- Only session_blocks changes. Already-booked jobs remain booked.
end $$;
create or replace function public.admin_set_session_blocks(p_date date,p_team uuid,p_sessions text[],p_blocked boolean,p_note text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 if p_sessions is null or cardinality(p_sessions) not between 1 and 3
  or not p_sessions <@ array['Morning','Midday','Afternoon'] then raise exception 'Choose one to three current sessions'; end if;
 if p_date is null or p_date < (now() at time zone 'America/Vancouver')::date then
  raise exception 'Past dates cannot be locked or unlocked (Vancouver time)'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,session,blocked,internal_note)
 select p_date,coalesce(p_team::text,'all'),p_team,s,p_blocked,coalesce(p_note,'') from (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,internal_note=coalesce(p_note,public.session_blocks.internal_note);
end $$;
-- CREATE OR REPLACE preserves the existing admin-only function grants and RLS.
commit;

```
