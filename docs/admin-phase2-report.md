Latest update: [Unit / Suite and email helpers](admin-unit-email-report.md).

Latest update: [People save fix and strict training dates](admin-people-save-fix-report.md).

Latest update: [Admin address autocomplete](admin-address-report.md).

Latest update: [People skill training dates](admin-training-dates-report.md).

Latest update: [Service needs and job-first team-up](admin-service-needs-report.md).

Latest update: [Grouped skills, planning board and admin sign-in routing](admin-planning-report.md).

# LIVO Admin Phase 2 — final three-session scheduling

Branch: `admin-phase2`. This update starts at `4e3dce2`. It retains People, Daily team-up, the existing LIVO sidebar and private photos, and replaces the four-session schedule with the final model below. Push to GitHub/Netlify preview is authorized. **No SQL is applied, no Edge Functions are deployed, and no merge is performed.**

## Final operating sessions (admin only)

| Session | Admin hours |
|---|---|
| Morning | 8:00–10:30 am |
| Midday | 11:00 am–2:00 pm |
| Afternoon | 2:30–5:00 pm |

Evening is removed from active columns, selection menus, team capacity, block controls and timing calculations. Historical bookings remain readable in a separate **Evening (old)** list and in booking detail/Today/crew previews. They reserve no current sessions, even if they retain an old team link. Choosing a current session explicitly moves an old booking into the new model. Retired Evening blocks/notes are archived in a private, non-API table instead of silently dropped.

The public booking page, public API module and `services.ts` are unchanged. Admin's Midday/Afternoon operating hours intentionally override the public catalogue's old arrival-window hours for this admin-only step.

## Exact turnover hours from services.ts

| Booking window | Exact hours in source | Admin mapping |
|---|---|---|
| Early Turnover | **10:00 am–1:00 pm** | Morning |
| Standard Turnover | **11:00 am–3:00 pm** | Midday |
| Late Turnover | **1:00–4:00 pm** | Afternoon |

These source ranges differ from the mapped admin sessions; the requested name mapping is used without changing original `visit_time` values. Agree a visit time and unknown windows remain without a session until admin chooses one.

## Lunch

- Every dated team defaults to **12:00–12:30 pm** lunch. The break is always 30 minutes and is displayed **inside its Midday box**, including when a job spans Morning+Midday or Midday+Afternoon.
- Ali confirmed the entire break must fit within 12:00–1:00, so start time is editable from **12:00 to 12:30**, latest end 1:00. UI, client validation and SQL enforce that boundary.
- Lunch is saved per team/date, copied with yesterday's team roster, and never becomes a fourth session or consumes another capacity slot.
- The 2:00–2:30 pm gap is not lunch and is not a bookable admin session.

## Service lengths and automatic capacity

- Schedule has an expandable **Service lengths** editor for all 14 LIVO services. Each service defaults to **1** and can be changed to **1, 2 or 3 sessions**. Examples such as Move-out/After-construction can be set to 2; no service is silently seeded with a non-default duration.
- One-session jobs take one box. Two-session jobs can start Morning (Morning+Midday) or Midday (Midday+Afternoon). Three-session jobs can start Morning only. Jobs never skip a session or spill to another date.
- Each team automatically has **3 sessions per day**, with no overlap in any session. The old editable Max jobs per session field is removed. SQL exposes a generated, read-only `max_sessions_per_day=3`.
- One job card spans its occupied columns on desktop. On phone, a single connected job group contains the same card and its consecutive stacked session boxes; the card is not duplicated. Lunch remains in Midday within that group.
- A two-session job plus a one-session job fills the day. Three separate one-session jobs also fill it. A three-session job fills the entire day. Cancelled and old Evening jobs do not occupy capacity; completed jobs retain their used sessions.
- Eligibility checks every occupied session for existing work and team/global blocks, in addition to skills and the active daily Lead. Service filtering does not change occupancy.
- Bookings store `session_length` as a duration snapshot. Service length changes update pending future jobs atomically; changes that cause overlap or no longer fit are refused. Completed/cancelled/past jobs retain their historical snapshot. Assignment uses the current service length.
- The SQL repeats range, qualification, block and overlap checks under the existing schedule transaction lock, including cancelled/completed restores. A migration-boundary check refuses pre-existing future overlaps rather than guessing which job to move.

## People, team-up and existing admin behavior retained

People cards retain private photo uploads/signed URLs, Lead/Crew, Active/Off, verified service checkboxes and dated roster-day counts. Existing staff IDs and `crew_lead_id` links stay intact. Daily rosters retain drag/tap moves, vehicle, membership, Lead, service coverage, copy-yesterday and removal guards. Day/Week views, service filter, Needs a time/No team queues, internal notes, per-team/session blocks, Block day and Block for all teams remain.

The real LIVO sidebar/logo, outline icons, active highlight, divider, Soon tags and Ali Javid / Owner + Log out are preserved. People/Team-up links remain in the phone More menu. No sidebar redesign was introduced in this step.

Crew preview/digest source now displays multi-session spans and Evening (old), using the stored duration; the nightly query includes that duration. Those functions remain **undeployed**. Customer confirmation/auth functions remain unchanged.

New team/session blocks, service lengths and skill-based capacity are still not connected to public customer availability in this step. The retained legacy public tables/RPC are not replaced by this admin update.

## Files changed in this update

- `src/lib/admin/roster-model.ts`: three sessions, consecutive occupancy, service lengths, old Evening exclusion and lunch labels.
- `src/lib/admin/roster-catalog.ts`: final admin operating hours; service catalogue identities still read from services.ts.
- `src/lib/admin/roster-data.ts`: service-length CRUD, duration snapshots, fixed automatic capacity, dated lunch CRUD, legacy cache normalization.
- `src/lib/admin/roster-ui.ts`: three-column grid, shared multi-session cards, service length editor, lunch controls, old Evening list, valid start-session choices, removal of per-team capacity input.
- `src/lib/admin/model.ts`, `src/lib/admin/app.ts`: updated Midday/Afternoon timing and readable legacy labels in Today/booking detail.
- `src/styles/admin.css`: three-column layout, spanning/connected job groups, lunch presentation and service settings.
- `supabase/migrations/20261203060617_admin_three_sessions_lengths_lunch.sql`: the new, unapplied migration for this update. No older migration file was modified.
- `supabase/functions/_shared/crew-message.ts`, `supabase/functions/crew-next-day/index.ts`: admin crew message span/legacy compatibility only; not deployed.
- `tests/admin-roster.test.ts`, `tests/admin-phase2.browser.cjs`, `tests/admin-phase2.edge.test.ts`: updated/new multi-session, lunch, legacy and compatibility checks.
- `docs/admin-phase2-report.md`: this final report, including full Phase 2 SQL in application order.

Unchanged in this step: `src/pages/book.astro`, `src/lib/api.ts`, `src/data/services.ts`, `public/`, public layouts, redirects, send-booking-confirmation, customer-auth, People/team-up route files and sidebar component.

## Checks and limits

- Production build: **32 generated pages** (31 index routes plus 404). All 31 index routes return HTTP 200.
- Browser/admin TypeScript and both crew Edge Function type checks pass.
- **24 Node tests** and **8 mocked Edge tests** pass. No real messages are sent.
- **22 axe WCAG A/AA scans** at 1280px and 390px: zero violations and zero horizontal overflow. Desktop and phone renderings inspected.
- Browser flows verify a two-session card appears once across Morning+Midday, both boxes count occupied, lunch remains in Midday and moves to 12:30–1:00, a 12:45 start is invalid, total team usage is 3/3 after another Afternoon job, a conflicting service-length increase is refused, old Evening stays readable without an active column, and existing People/team-up/skill/Lead/block behaviors still work.
- Unit coverage additionally verifies both legal two-session starts, three-session all-day occupancy, no spill beyond Afternoon, occupied second-session conflicts, cancelled jobs, global block precedence, and old Evening exclusion.
- PostgreSQL SQL/PLpgSQL parser: the new migration has **33 SQL statements and 12 PLpgSQL blocks**; all Phase 2 SQL below is parsed without execution. Full source blocks match migration files exactly. Public-file and earlier-migration diffs are empty. `git diff --check` passes.

Not performed: SQL application/runtime RLS, Storage/provider integration, live concurrency tests, function deployment or merge. The Netlify preview should be reviewed with `?demo=1`, since the new migrations are intentionally not applied. This fixture mode does not send or write live data.

## Full final Phase 2 SQL — NOT APPLIED

The complete versioned Phase 2 migration chain is printed below in application order. Existing Phase 1 migrations remain prerequisites. Historical files include the earlier four-session definitions; the **last migration is authoritative** and transitions the final active model to exactly three sessions while preserving legacy data. No historical migration was edited.

### 20261203043716_admin_phase2_slots_crew.sql

```sql
-- REVIEW ONLY: do not apply until the matching Edge Functions are reviewed.
begin;
-- One global team count; dated window rules override it without being reset.
create table public.slot_settings (
  id boolean primary key default true check (id),
  teams_available integer not null default 1 check (teams_available between 0 and 100)
);
insert into public.slot_settings (id) values (true);
create table public.slot_windows (time_window text primary key);
insert into public.slot_windows (time_window) values
 ('Morning'), ('Midday'), ('Afternoon'), ('Early Turnover'),
 ('Standard Turnover'), ('Late Turnover'), ('Agree a visit time');
create table public.slot_rules (
  date date not null,
  time_window text not null references public.slot_windows(time_window),
  capacity integer check (capacity between 0 and 100),
  blocked boolean not null default false,
  internal_note text not null default '' check (length(internal_note) <= 10000),
  primary key (date, time_window)
);
alter table public.slot_settings enable row level security;
alter table public.slot_windows enable row level security;
alter table public.slot_rules enable row level security;
revoke all on public.slot_settings, public.slot_windows, public.slot_rules from anon, authenticated;
grant select on public.slot_windows to authenticated;
grant select, update on public.slot_settings to authenticated;
grant select, insert, update, delete on public.slot_rules to authenticated;
grant all on public.slot_settings, public.slot_windows, public.slot_rules to service_role;
create policy admin_slot_windows on public.slot_windows for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_settings on public.slot_settings for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_rules on public.slot_rules for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
alter table public.bookings add column crew_notified_at timestamptz;
create index bookings_slot_capacity_idx on public.bookings(visit_date, visit_time)
 where kind = 'booking' and status <> 'cancelled';

create schema if not exists private;
revoke all on schema private from public;
-- Serialize capacity-affecting writes, including admin reschedules and rules.
-- One short transaction lock avoids lock-order deadlocks across whole-day edits.
create function private.lock_schedule() returns trigger
language plpgsql set search_path = '' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 return null;
end $$;
create trigger lock_booking_schedule before insert or update or delete on public.bookings
 for each statement execute function private.lock_schedule();
create trigger lock_slot_rules before insert or update or delete on public.slot_rules
 for each statement execute function private.lock_schedule();
create trigger lock_slot_settings before insert or update or delete on public.slot_settings
 for each statement execute function private.lock_schedule();

-- Definer is needed to count all jobs regardless of the caller's RLS visibility.
-- Trigger only; never callable as a public API.
create function private.enforce_slot_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer; is_blocked boolean;
begin
 if new.kind <> 'booking' or new.status = 'cancelled' then return new; end if;
 if TG_OP = 'UPDATE' then
  if old.kind = 'booking' and old.status <> 'cancelled'
   and old.visit_date = new.visit_date and old.visit_time = new.visit_time then
   return new;
  end if;
 end if;
 select coalesce(r.capacity, s.teams_available), coalesce(r.blocked, false)
 into cap, is_blocked from public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.time_window = w.time_window and r.date = new.visit_date
 where s.id = true and w.time_window = new.visit_time;
 if cap is null or is_blocked or (select count(*) from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date = new.visit_date and b.visit_time = new.visit_time and b.id <> new.id) >= cap then
  raise exception using errcode = 'P0001', message = 'slot_unavailable';
 end if;
 return new;
end $$;
revoke all on function private.lock_schedule(), private.enforce_slot_capacity() from public;
create trigger enforce_slot_capacity before insert or update on public.bookings
 for each row execute function private.enforce_slot_capacity();

-- Deliberately privileged, read-only aggregate boundary: raw bookings/rules stay
-- private. No counts, capacity, notes, customer fields or reasons can be returned.
create function public.slot_availability(start_date date, end_date date)
returns table(date date, "window" text, available boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
 if start_date is null or end_date is null or end_date < start_date
  or end_date - start_date > 61 then
  raise exception 'Choose a range of at most 62 days';
 end if;
 return query
 select d.day::date, w.time_window,
  not coalesce(r.blocked, false) and coalesce(n.booked, 0) < coalesce(r.capacity, s.teams_available)
 from pg_catalog.generate_series(start_date::timestamp, end_date::timestamp, interval '1 day') d(day)
 cross join public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.date = d.day::date and r.time_window = w.time_window
 left join (
  select b.visit_date, b.visit_time, count(*) booked from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date between start_date and end_date group by b.visit_date, b.visit_time
 ) n on n.visit_date = d.day::date and n.visit_time = w.time_window
 where s.id = true;
end $$;
revoke all on function public.slot_availability(date,date) from public;
grant execute on function public.slot_availability(date,date) to anon, authenticated, service_role;

-- One-tap admin block; invoker RLS applies. Existing capacity/notes are untouched.
create function public.block_schedule_windows(p_date date, p_windows text[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
 if coalesce((select auth.jwt()->'app_metadata'->>'role'), '') <> 'admin' then
  raise exception using errcode = '42501', message = 'Admin session required';
 end if;
 if p_date is null or p_windows is null or cardinality(p_windows) not between 1 and 7 then
  raise exception 'Choose a date and valid windows';
 end if;
 insert into public.slot_rules (date, time_window, blocked)
 select p_date, w, true from (select distinct unnest(p_windows) as w) windows
 on conflict (date, time_window) do update set blocked = true;
end $$;
revoke all on function public.block_schedule_windows(date,text[]) from public;
grant execute on function public.block_schedule_windows(date,text[]) to authenticated;

-- Claims prevent concurrent/retried sends from duplicating an accepted message.
-- An uncertain provider result stays claimed for manual review rather than retrying.
create table public.crew_sms_log (
 id uuid primary key default gen_random_uuid(),
 dedupe_key text not null unique,
 booking_id uuid references public.bookings(id) on delete set null,
 staff_id uuid not null references public.staff(id),
 state text not null default 'sending' check (state in ('sending','sent','failed','unknown')),
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_sid text
);
alter table public.crew_sms_log enable row level security;
revoke all on public.crew_sms_log from anon, authenticated;
grant select on public.crew_sms_log to authenticated;
grant all on public.crew_sms_log to service_role;
create policy admin_crew_sms_read on public.crew_sms_log for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
```

### 20261203053133_admin_people_skills_photos.sql

```sql
-- REVIEW ONLY. New admin model; do not apply or deploy in this step.
begin;
create table public.admin_services (
 id text primary key, name text not null, division text not null,
 division_name text not null, slug text not null, unique(division, slug)
);
-- Snapshot of published services.ts service identities, without prices.
insert into public.admin_services(id,name,division,division_name,slug) values
 ('house-cleaning/regular-cleaning', 'Standard House Cleaning', 'house-cleaning', 'House Cleaning', 'regular-cleaning'),
 ('move-cleaning/move-in-move-out-cleaning', 'Move-In / Move-Out Cleaning', 'move-cleaning', 'Move-In / Move-Out Cleaning', 'move-in-move-out-cleaning'),
 ('airbnb-cleaning/turnover-cleaning', 'Airbnb Turnover Cleaning', 'airbnb-cleaning', 'Airbnb Turnover Cleaning', 'turnover-cleaning'),
 ('detail-cleaning/appliance-detail-cleaning', 'Appliance & Detail Cleaning', 'detail-cleaning', 'Appliance & Detail Cleaning', 'appliance-detail-cleaning'),
 ('construction-cleaning/post-construction-cleaning', 'Home Renovations & New Builds', 'construction-cleaning', 'Post-Construction Cleaning', 'post-construction-cleaning'),
 ('construction-cleaning/commercial-construction-cleaning', 'Commercial Construction & Fit-Outs', 'construction-cleaning', 'Post-Construction Cleaning', 'commercial-construction-cleaning'),
 ('junk-removal/single-item-pickup', 'One Item Pickup', 'junk-removal', 'Junk Removal', 'single-item-pickup'),
 ('junk-removal/junk-removal-by-load', 'Home & Garage Clearouts', 'junk-removal', 'Junk Removal', 'junk-removal-by-load'),
 ('junk-removal/renovation-debris', 'Renovation Waste', 'junk-removal', 'Junk Removal', 'renovation-debris'),
 ('junk-removal/hot-tub-removal', 'Hot Tub Removal', 'junk-removal', 'Junk Removal', 'hot-tub-removal'),
 ('junk-removal/office-clearouts', 'Office & Building Clearouts', 'junk-removal', 'Junk Removal', 'office-clearouts'),
 ('commercial-cleaning/office-cleaning', 'Office Cleaning', 'commercial-cleaning', 'Office & Strata Cleaning', 'office-cleaning'),
 ('commercial-cleaning/strata-cleaning', 'Strata Common-Area Cleaning', 'commercial-cleaning', 'Office & Strata Cleaning', 'strata-cleaning'),
 ('restaurant-kitchen-cleaning/kitchen-cleaning', 'Restaurant & Kitchen Cleaning', 'restaurant-kitchen-cleaning', 'Restaurant & Kitchen Cleaning', 'kitchen-cleaning');
create table public.people (
 id uuid primary key references public.staff(id),
 name text not null check(length(trim(name)) between 1 and 120),
 phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 role text not null check(role in ('Lead','Crew')),
 active boolean not null default true,
 photo_path text check(photo_path is null or photo_path like id::text || '/%'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
insert into public.people(id,name,phone,role,active,created_at,updated_at)
 select id,name,phone,case when role in ('manager','supervisor') then 'Lead' else 'Crew' end,
 active,created_at,updated_at from public.staff;
create table public.person_skills (
 person_id uuid not null references public.people(id),
 service_id text not null references public.admin_services(id), primary key(person_id,service_id)
);
-- Existing staff identities/crew_lead_id remain intact. Skills are intentionally
-- unverified, not guessed; admin ticks verified skills before assigning teams.
alter table public.people enable row level security;
alter table public.person_skills enable row level security;
alter table public.admin_services enable row level security;
revoke all on public.people,public.person_skills,public.admin_services from anon,authenticated;
grant select,insert,update on public.people to authenticated;
grant select,insert,delete on public.person_skills to authenticated;
grant select on public.admin_services to authenticated;
grant all on public.people,public.person_skills,public.admin_services to service_role;
create policy admin_people on public.people for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_person_skills on public.person_skills for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_service_catalog on public.admin_services for select to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin');
create function public.admin_save_person(p_id uuid,p_name text,p_phone text,p_role text,p_active boolean,p_skills text[],p_photo_path text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.staff(id,name,phone,role,active) values(p_id,trim(p_name),p_phone,case when p_role='Lead' then 'supervisor' else 'crew' end,p_active)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,
 role=excluded.role,active=excluded.active,updated_at=now();
 insert into public.people(id,name,phone,role,active,photo_path) values(p_id,trim(p_name),p_phone,p_role,p_active,p_photo_path)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,
 active=excluded.active,photo_path=excluded.photo_path,updated_at=now();
 delete from public.person_skills where person_id=p_id;
 insert into public.person_skills(person_id,service_id) select p_id,s from (select distinct unnest(coalesce(p_skills,'{}'::text[])) s) skills;
end $$;
revoke all on function public.admin_save_person(uuid,text,text,text,boolean,text[],text) from public;
grant execute on function public.admin_save_person(uuid,text,text,text,boolean,text[],text) to authenticated;
-- Mirror profile edits to legacy staff so existing booking/crew texting stays valid.
create function private.mirror_person_staff() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.staff set name=new.name,phone=new.phone,
 role=case when new.role='Lead' then 'supervisor' else 'crew' end,
 active=new.active,updated_at=now() where id=new.id;
 return new;
end $$;
revoke all on function private.mirror_person_staff() from public;
create trigger mirror_person_staff after update on public.people
 for each row execute function private.mirror_person_staff();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('admin-people-photos','admin-people-photos',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy admin_people_photo_read on storage.objects for select to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_people_photo_insert on storage.objects for insert to authenticated
 with check(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin'
 and exists(select 1 from public.people p where p.id::text=(storage.foldername(storage.objects.name))[1]));
create policy admin_people_photo_update on storage.objects for update to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin')
 with check(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin'
 and exists(select 1 from public.people p where p.id::text=(storage.foldername(storage.objects.name))[1]));
create policy admin_people_photo_delete on storage.objects for delete to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin');
commit;
```

### 20261203053134_admin_daily_teams.sql

```sql
-- REVIEW ONLY. Apply after people/skills, never in this task.
begin;
create table public.teams (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 80),
 vehicle text not null default '' check(length(vehicle)<=120),
 max_jobs_per_session integer not null default 1 check(max_jobs_per_session between 1 and 10)
);
create table public.daily_teams (
 date date not null,team_id uuid not null references public.teams(id),
 name text not null check(length(trim(name)) between 1 and 80),
 vehicle text not null default '' check(length(vehicle)<=120),
 lead_id uuid references public.people(id),primary key(date,team_id)
);
create table public.daily_team_members (
 date date not null,person_id uuid not null references public.people(id),team_id uuid not null,
 primary key(date,person_id), unique(date,person_id,team_id),
 foreign key(date,team_id) references public.daily_teams(date,team_id) on delete cascade
);
alter table public.daily_teams add constraint daily_team_lead_is_member
 foreign key(date,lead_id,team_id) references public.daily_team_members(date,person_id,team_id)
 deferrable initially deferred;
alter table public.teams enable row level security;
alter table public.daily_teams enable row level security;
alter table public.daily_team_members enable row level security;
revoke all on public.teams,public.daily_teams,public.daily_team_members from anon,authenticated;
grant select,insert,update,delete on public.teams,public.daily_teams,public.daily_team_members to authenticated;
grant all on public.teams,public.daily_teams,public.daily_team_members to service_role;
create policy admin_teams on public.teams for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_daily_teams on public.daily_teams for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_daily_members on public.daily_team_members for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
-- Serialize roster, skills and assignment changes with the existing booking lock.
create trigger lock_people before insert or update or delete on public.people for each statement execute function private.lock_schedule();
create trigger lock_person_skills before insert or update or delete on public.person_skills for each statement execute function private.lock_schedule();
create trigger lock_teams before insert or update or delete on public.teams for each statement execute function private.lock_schedule();
create trigger lock_daily_teams before insert or update or delete on public.daily_teams for each statement execute function private.lock_schedule();
create trigger lock_daily_members before insert or update or delete on public.daily_team_members for each statement execute function private.lock_schedule();
create function public.admin_save_daily_team(p_date date,p_team uuid,p_name text,p_vehicle text,p_capacity integer default 1)
returns uuid language plpgsql security invoker set search_path='' as $$
declare team uuid:=coalesce(p_team,gen_random_uuid());
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.teams(id,name,vehicle,max_jobs_per_session) values(team,p_name,p_vehicle,p_capacity)
 on conflict(id) do update set name=excluded.name,vehicle=excluded.vehicle,max_jobs_per_session=excluded.max_jobs_per_session;
 insert into public.daily_teams(date,team_id,name,vehicle) values(p_date,team,p_name,p_vehicle)
 on conflict(date,team_id) do update set name=excluded.name,vehicle=excluded.vehicle;
 return team;
end $$;
create function public.admin_move_person(p_date date,p_person uuid,p_team uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_team is not null and not exists(select 1 from public.people where id=p_person and active) then
  raise exception 'Only active people can join a team'; end if;
 update public.daily_teams set lead_id=null where date=p_date and lead_id=p_person and (p_team is null or team_id<>p_team);
 if p_team is null then delete from public.daily_team_members where date=p_date and person_id=p_person;
 else
  insert into public.daily_team_members(date,person_id,team_id) values(p_date,p_person,p_team)
  on conflict(date,person_id) do update set team_id=excluded.team_id;
  update public.daily_teams set lead_id=p_person where date=p_date and team_id=p_team and lead_id is null
   and exists(select 1 from public.people where id=p_person and role='Lead' and active);
 end if;
end $$;
create function public.admin_set_team_lead(p_date date,p_team uuid,p_lead uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_lead is not null and not exists(select 1 from public.people p join public.daily_team_members m on m.person_id=p.id
  where m.date=p_date and m.team_id=p_team and p.id=p_lead and p.active and p.role='Lead') then
  raise exception 'Choose an active Lead who is in this team'; end if;
 update public.daily_teams set lead_id=p_lead where date=p_date and team_id=p_team;
end $$;
create function public.admin_copy_yesterday(p_date date)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if exists(select 1 from public.daily_teams where date=p_date) then raise exception 'Copy teams onto an empty day; existing teams will not be replaced'; end if;
 if not exists(select 1 from public.daily_teams where date=p_date-1) then raise exception 'Yesterday has no teams to copy'; end if;
 insert into public.daily_teams(date,team_id,name,vehicle)
 select p_date,team_id,name,vehicle from public.daily_teams where date=p_date-1;
 insert into public.daily_team_members(date,person_id,team_id)
 select p_date,m.person_id,m.team_id from public.daily_team_members m join public.people p on p.id=m.person_id
 where m.date=p_date-1 and p.active;
 update public.daily_teams d set lead_id=y.lead_id from public.daily_teams y,public.people p
 where d.date=p_date and y.date=p_date-1 and d.team_id=y.team_id and p.id=y.lead_id and p.active and p.role='Lead'
 and exists(select 1 from public.daily_team_members m where m.date=p_date and m.team_id=d.team_id and m.person_id=p.id);
end $$;
revoke all on function public.admin_save_daily_team(date,uuid,text,text,integer),public.admin_move_person(date,uuid,uuid),
 public.admin_set_team_lead(date,uuid,uuid),public.admin_copy_yesterday(date) from public;
grant execute on function public.admin_save_daily_team(date,uuid,text,text,integer),public.admin_move_person(date,uuid,uuid),
 public.admin_set_team_lead(date,uuid,uuid),public.admin_copy_yesterday(date) to authenticated;
commit;
```

### 20261203053135_admin_team_sessions.sql

```sql
-- REVIEW ONLY. Admin-side team/session model. Public browser/Edge source unchanged.
begin;
alter table public.bookings add column team_id uuid references public.teams(id);
alter table public.bookings add column session text check(session in ('Morning','Midday','Afternoon','Evening'));
alter table public.bookings add column admin_service_id text references public.admin_services(id);
alter table public.bookings add constraint booking_daily_team foreign key(visit_date,team_id)
 references public.daily_teams(date,team_id) deferrable initially deferred;
alter table public.bookings add constraint assigned_team_needs_session check(team_id is null or session is not null);
create function private.window_session(window_name text) returns text
language sql immutable set search_path='' as $$
 select case window_name when 'Morning' then 'Morning' when 'Midday' then 'Midday'
 when 'Afternoon' then 'Afternoon' when 'Evening' then 'Evening'
 when 'Early Turnover' then 'Morning' when 'Standard Turnover' then 'Midday'
 when 'Late Turnover' then 'Afternoon' else null end
$$;
revoke all on function private.window_session(text) from public;
update public.bookings set session=private.window_session(visit_time);
update public.bookings b set admin_service_id=s.id from public.admin_services s
 where b.division=s.division and b.sub_service=s.slug;
create table public.session_blocks (
 date date not null,scope text not null,team_id uuid,session text not null
 check(session in ('Morning','Midday','Afternoon','Evening')),
 blocked boolean not null default true,internal_note text not null default '' check(length(internal_note)<=50000),
 primary key(date,scope,session),
 check((team_id is null and scope='all') or (team_id is not null and scope=team_id::text)),
 foreign key(date,team_id) references public.daily_teams(date,team_id) on delete cascade
);
-- Existing named-window blocks become global session blocks. Colliding turnover
-- blocks merge safely; notes are retained. No people/teams are invented.
insert into public.session_blocks(date,scope,team_id,session,blocked,internal_note)
 select date,'all',null,private.window_session(time_window),bool_or(blocked),
 coalesce(string_agg(distinct nullif(internal_note,''),E'\n') filter(where internal_note<>''),'')
 from public.slot_rules where private.window_session(time_window) is not null
 group by date,private.window_session(time_window)
 having bool_or(blocked) or bool_or(internal_note<>'');
insert into public.session_blocks(date,scope,team_id,session,blocked)
 select date,'all',null,'Evening',true from public.slot_rules
 group by date having count(distinct time_window)=7 and bool_and(blocked);
alter table public.session_blocks enable row level security;
revoke all on public.session_blocks from anon,authenticated;
grant select,insert,update,delete on public.session_blocks to authenticated;
grant all on public.session_blocks to service_role;
create policy admin_session_blocks on public.session_blocks for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create trigger lock_session_blocks before insert or update or delete on public.session_blocks
 for each statement execute function private.lock_schedule();
create index bookings_team_session_idx on public.bookings(visit_date,team_id,session)
 where kind='booking' and status<>'cancelled';
create index daily_member_person_idx on public.daily_team_members(person_id,date);
-- Resolver is conservative: ambiguous legacy jobs need an explicit admin service.
create function private.job_service(b public.bookings) returns text
language plpgsql stable security definer set search_path='' as $$
declare result text; n integer;
begin
 if b.admin_service_id is not null then return b.admin_service_id; end if;
 select id into result from public.admin_services where division=b.division and slug=b.sub_service;
 if result is not null then return result; end if;
 select count(*),min(s.id) into n,result from public.admin_services s where exists(
  select 1 from jsonb_array_elements(case when jsonb_typeof(b.items)='array' then b.items else '[]'::jsonb end) i
  where i->>'group'=s.name or i->>'svcName'=s.name);
 if n=1 then return result; end if;
 select count(*),min(s.id) into n,result from public.admin_services s where s.division=b.division or exists(
  select 1 from jsonb_array_elements(case when jsonb_typeof(b.items)='array' then b.items else '[]'::jsonb end) i where i->>'svcName'=s.division_name);
 return case when n=1 then result else null end;
end $$;
revoke all on function private.job_service(public.bookings) from public;
-- Keep the old public window guard intact; only admin/team assignments use the
-- new model. This is a new function definition, not an edit of historical SQL.
create or replace function private.enforce_slot_capacity() returns trigger
language plpgsql security definer set search_path='' as $$
declare cap integer; is_blocked boolean;
begin
 if new.team_id is not null or (select auth.jwt()->'app_metadata'->>'role')='admin' then return new; end if;
 if new.kind<>'booking' or new.status='cancelled' then return new; end if;
 if TG_OP='UPDATE' then
  if old.kind='booking' and old.status<>'cancelled' and old.visit_date=new.visit_date and old.visit_time=new.visit_time then return new; end if;
 end if;
 select coalesce(r.capacity,s.teams_available),coalesce(r.blocked,false) into cap,is_blocked
 from public.slot_windows w cross join public.slot_settings s
 left join public.slot_rules r on r.time_window=w.time_window and r.date=new.visit_date
 where s.id=true and w.time_window=new.visit_time;
 if cap is null or is_blocked or (select count(*) from public.bookings b where b.kind='booking' and b.status<>'cancelled'
  and b.visit_date=new.visit_date and b.visit_time=new.visit_time and b.id<>new.id)>=cap then
  raise exception using errcode='P0001',message='slot_unavailable'; end if;
 return new;
end $$;
create function private.enforce_team_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare lead uuid; cap integer; svc text; changed boolean:=true;
begin
 if TG_OP='INSERT' then
  if new.session is null then new.session:=private.window_session(new.visit_time); end if;
 else
  if new.visit_time is distinct from old.visit_time and new.session is not distinct from old.session then
   new.session:=private.window_session(new.visit_time); end if;
  if new.session is distinct from old.session and new.scheduled_start_at is not distinct from old.scheduled_start_at then
   new.scheduled_start_at:=null; end if;
  changed:=new.team_id is distinct from old.team_id or new.session is distinct from old.session
   or new.visit_date is distinct from old.visit_date or new.admin_service_id is distinct from old.admin_service_id
   or new.division is distinct from old.division or new.sub_service is distinct from old.sub_service
   or new.items is distinct from old.items or new.kind is distinct from old.kind
   or old.status='cancelled' or (old.status='completed' and new.status<>'completed');
 end if;
 if new.kind<>'booking' or new.status='cancelled' or new.team_id is null then return new; end if;
 select d.lead_id,t.max_jobs_per_session into lead,cap from public.daily_teams d join public.teams t on t.id=d.team_id
 where d.date=new.visit_date and d.team_id=new.team_id;
 if lead is not null then new.crew_lead_id:=lead; end if;
 if not changed then return new; end if;
 if new.session is null or cap is null then raise exception 'Choose a team and session for this date'; end if;
 if not exists(select 1 from public.people p join public.daily_team_members m on m.person_id=p.id
  where p.id=lead and p.active and p.role='Lead' and m.date=new.visit_date and m.team_id=new.team_id) then
  raise exception 'This team needs an active Lead'; end if;
 svc:=private.job_service(new);
 if svc is null or not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
  join public.person_skills s on s.person_id=p.id where m.date=new.visit_date and m.team_id=new.team_id and p.active and s.service_id=svc) then
  raise exception 'This team does not cover the service'; end if;
 if exists(select 1 from public.session_blocks b where b.date=new.visit_date and b.session=new.session and b.blocked
  and (b.team_id is null or b.team_id=new.team_id)) then raise exception 'This team session is blocked'; end if;
 if (select count(*) from public.bookings b where b.kind='booking' and b.status<>'cancelled' and b.visit_date=new.visit_date
  and b.team_id=new.team_id and b.session=new.session and b.id<>new.id)>=cap then raise exception 'This team session is full'; end if;
 return new;
end $$;
revoke all on function private.enforce_team_assignment() from public;
create trigger enforce_team_assignment before insert or update on public.bookings
 for each row execute function private.enforce_team_assignment();
-- Recheck pending/future assignments when a person/skill/team/lead changes. A
-- member move cannot silently leave booked work without a qualified team.
create function private.check_roster_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare b public.bookings; lead uuid; cap integer; svc text;
begin
 for b in select * from public.bookings where kind='booking' and status not in ('cancelled','completed') and team_id is not null
  and visit_date >= (now() at time zone 'America/Vancouver')::date loop
  select d.lead_id,t.max_jobs_per_session into lead,cap from public.daily_teams d join public.teams t on t.id=d.team_id
   where d.date=b.visit_date and d.team_id=b.team_id;
  svc:=private.job_service(b);
  if cap is null or not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
   where m.date=b.visit_date and m.team_id=b.team_id and p.id=lead and p.active and p.role='Lead')
   or not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id join public.person_skills s on s.person_id=p.id
    where m.date=b.visit_date and m.team_id=b.team_id and p.active and s.service_id=svc) then
   raise exception 'Reassign booked jobs before changing this team, Lead or skill'; end if;
  if (select count(*) from public.bookings j where j.kind='booking' and j.status<>'cancelled' and j.visit_date=b.visit_date
   and j.team_id=b.team_id and j.session=b.session)>cap then raise exception 'Capacity cannot be less than already assigned jobs'; end if;
 end loop;
 return null;
end $$;
revoke all on function private.check_roster_integrity() from public;
create constraint trigger roster_people_check after insert or update or delete on public.people deferrable initially deferred
 for each row execute function private.check_roster_integrity();
create constraint trigger roster_skills_check after insert or update or delete on public.person_skills deferrable initially deferred
 for each row execute function private.check_roster_integrity();
create constraint trigger roster_members_check after insert or update or delete on public.daily_team_members deferrable initially deferred
 for each row execute function private.check_roster_integrity();
create constraint trigger roster_daily_check after insert or update or delete on public.daily_teams deferrable initially deferred
 for each row execute function private.check_roster_integrity();
create constraint trigger roster_capacity_check after update on public.teams deferrable initially deferred
 for each row execute function private.check_roster_integrity();
create function private.sync_daily_crew_lead() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.lead_id is distinct from old.lead_id and new.lead_id is not null then
  update public.bookings set crew_lead_id=new.lead_id where visit_date=new.date and team_id=new.team_id;
 end if; return new;
end $$;
revoke all on function private.sync_daily_crew_lead() from public;
create trigger sync_daily_crew_lead after update on public.daily_teams for each row execute function private.sync_daily_crew_lead();
create function public.admin_assign_job(p_booking uuid,p_team uuid,p_session text,p_service text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 update public.bookings set team_id=p_team,session=p_session,admin_service_id=coalesce(p_service,admin_service_id)
 where id=p_booking and kind='booking' and status<>'cancelled';
 if not found then raise exception 'Active booking not found'; end if;
end $$;
create function public.admin_remove_daily_team(p_date date,p_team uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if exists(select 1 from public.bookings where visit_date=p_date and team_id=p_team) then
  raise exception 'Unassign this day''s jobs before removing the team'; end if;
 delete from public.daily_teams where date=p_date and team_id=p_team;
end $$;
create function public.admin_set_session_blocks(p_date date,p_team uuid,p_sessions text[],p_blocked boolean,p_note text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 if p_sessions is null or cardinality(p_sessions) not between 1 and 4 then raise exception 'Choose one to four sessions'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,session,blocked,internal_note)
 select p_date,coalesce(p_team::text,'all'),p_team,s,p_blocked,coalesce(p_note,'') from (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,internal_note=coalesce(p_note,public.session_blocks.internal_note);
end $$;
revoke all on function public.admin_assign_job(uuid,uuid,text,text),public.admin_remove_daily_team(date,uuid),
 public.admin_set_session_blocks(date,uuid,text[],boolean,text) from public;
grant execute on function public.admin_assign_job(uuid,uuid,text,text),public.admin_remove_daily_team(date,uuid),
 public.admin_set_session_blocks(date,uuid,text[],boolean,text) to authenticated;
commit;
```

### 20261203060617_admin_three_sessions_lengths_lunch.sql

```sql
-- REVIEW ONLY: new admin model; do not apply or deploy in this task.
begin;
alter table public.admin_services add column session_length integer not null default 1 check(session_length between 1 and 3);
alter table public.bookings add column session_length integer not null default 1 check(session_length between 1 and 3);
alter table public.daily_teams add column lunch_start time not null default '12:00'
 check(lunch_start between time '12:00' and time '12:30');
-- Archive retired blocks, preserving their notes without exposing an active Evening.
create table private.legacy_evening_session_blocks as select * from public.session_blocks where session='Evening';
alter table private.legacy_evening_session_blocks enable row level security;
revoke all on private.legacy_evening_session_blocks from public,anon,authenticated;
delete from public.session_blocks where session='Evening';
alter table public.session_blocks add constraint session_blocks_three_sessions check(session in ('Morning','Midday','Afternoon'));
alter table public.teams drop column max_jobs_per_session;
alter table public.teams add column max_sessions_per_day integer generated always as (3) stored;
-- Keep Evening in bookings' historical check so old rows stay readable.
alter table public.bookings add constraint assigned_job_fits_day check(
 team_id is null or session='Evening' or session='Morning'
 or (session='Midday' and session_length<=2) or (session='Afternoon' and session_length=1));
create or replace function private.window_session(window_name text) returns text
language sql immutable set search_path='' as $$
 select case window_name when 'Morning' then 'Morning' when 'Midday' then 'Midday'
 when 'Afternoon' then 'Afternoon' when 'Early Turnover' then 'Morning'
 when 'Standard Turnover' then 'Midday' when 'Late Turnover' then 'Afternoon' else null end
$$;
create function private.job_span(start_session text,length integer) returns text[]
language sql immutable set search_path='' as $$
 select case when array_position(array['Morning','Midday','Afternoon'],start_session) is null
  or length not between 1 and 3 or array_position(array['Morning','Midday','Afternoon'],start_session)+length-1>3
 then '{}'::text[] else (array['Morning','Midday','Afternoon'])[
  array_position(array['Morning','Midday','Afternoon'],start_session):
  array_position(array['Morning','Midday','Afternoon'],start_session)+length-1] end
$$;
revoke all on function private.job_span(text,integer) from public;
create or replace function private.enforce_team_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare lead uuid; svc text; length integer; span text[]; changed boolean:=true;
begin
 if TG_OP='INSERT' then
  if new.session is null then new.session:=private.window_session(new.visit_time); end if;
 else
  if new.visit_time is distinct from old.visit_time and new.session is not distinct from old.session then
   new.session:=private.window_session(new.visit_time); end if;
  if new.session is distinct from old.session and new.scheduled_start_at is not distinct from old.scheduled_start_at then
   new.scheduled_start_at:=null; end if;
  changed:=new.team_id is distinct from old.team_id or new.session is distinct from old.session
   or new.visit_date is distinct from old.visit_date or new.admin_service_id is distinct from old.admin_service_id
   or new.session_length is distinct from old.session_length or new.division is distinct from old.division
   or new.sub_service is distinct from old.sub_service or new.items is distinct from old.items
   or new.kind is distinct from old.kind or old.status='cancelled' or (old.status='completed' and new.status<>'completed');
 end if;
 if new.visit_time='Evening' and new.session is null then
  if TG_OP='INSERT' then raise exception 'Evening is retired; choose a current session';
  elsif old.visit_time is distinct from 'Evening' and old.session is distinct from 'Evening' then
   raise exception 'Evening is retired; choose a current session'; end if;
 end if;
 if new.session='Evening' then
  if TG_OP='UPDATE' then
   if old.session='Evening' and new.visit_date=old.visit_date and new.team_id is not distinct from old.team_id then return new; end if;
  end if;
  raise exception 'Evening is an old session. Choose Morning, Midday or Afternoon';
 end if;
 svc:=private.job_service(new);
 if changed then
  select s.session_length into length from public.admin_services s where s.id=svc;
  new.session_length:=coalesce(length,new.session_length,1);
 end if;
 if new.kind<>'booking' or new.status='cancelled' or new.team_id is null then return new; end if;
 select d.lead_id into lead from public.daily_teams d where d.date=new.visit_date and d.team_id=new.team_id;
 if lead is not null then new.crew_lead_id:=lead; end if;
 if not changed then return new; end if;
 span:=private.job_span(new.session,new.session_length);
 if cardinality(span)<>new.session_length then raise exception 'This service does not fit from the selected session'; end if;
 if not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
  where m.date=new.visit_date and m.team_id=new.team_id and p.id=lead and p.active and p.role='Lead') then
  raise exception 'This team needs an active Lead'; end if;
 if svc is null or not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
  join public.person_skills s on s.person_id=p.id where m.date=new.visit_date and m.team_id=new.team_id and p.active and s.service_id=svc) then
  raise exception 'This team does not cover the service'; end if;
 if exists(select 1 from public.session_blocks b where b.date=new.visit_date and b.session=any(span) and b.blocked
  and (b.team_id is null or b.team_id=new.team_id)) then raise exception 'One of the required team sessions is blocked'; end if;
 if exists(select 1 from public.bookings b where b.id<>new.id and b.kind='booking' and b.status<>'cancelled'
  and b.visit_date=new.visit_date and b.team_id=new.team_id and private.job_span(b.session,b.session_length) && span) then
  raise exception 'This team already has work in one of the required sessions'; end if;
 return new;
end $$;
create or replace function private.check_roster_integrity() returns trigger
language plpgsql security definer set search_path='' as $$
declare b public.bookings; lead uuid; svc text;
begin
 for b in select * from public.bookings where kind='booking' and status not in ('cancelled','completed') and team_id is not null
  and session<>'Evening' and visit_date>=(now() at time zone 'America/Vancouver')::date loop
  select d.lead_id into lead from public.daily_teams d where d.date=b.visit_date and d.team_id=b.team_id;
  svc:=private.job_service(b);
  if cardinality(private.job_span(b.session,b.session_length))<>b.session_length then raise exception 'A booked service no longer fits this day'; end if;
  if not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
    where m.date=b.visit_date and m.team_id=b.team_id and p.id=lead and p.active and p.role='Lead')
   or not exists(select 1 from public.daily_team_members m join public.people p on p.id=m.person_id join public.person_skills s on s.person_id=p.id
    where m.date=b.visit_date and m.team_id=b.team_id and p.active and s.service_id=svc) then
   raise exception 'Reassign booked jobs before changing this team, Lead or skill'; end if;
 end loop;
 if exists(select 1 from public.bookings j cross join lateral unnest(private.job_span(j.session,j.session_length)) occupied(session)
  where j.kind='booking' and j.status<>'cancelled' and j.team_id is not null and j.visit_date>=(now() at time zone 'America/Vancouver')::date
  group by j.visit_date,j.team_id,occupied.session having count(*)>1) then
  raise exception 'A team cannot use a session twice; reassign overlapping jobs first'; end if;
 return null;
end $$;
create or replace function public.admin_save_daily_team(p_date date,p_team uuid,p_name text,p_vehicle text,p_capacity integer default 1)
returns uuid language plpgsql security invoker set search_path='' as $$
declare team uuid:=coalesce(p_team,gen_random_uuid());
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 if p_capacity<>1 then raise exception 'Team capacity is automatic: three sessions per day'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.teams(id,name,vehicle) values(team,p_name,p_vehicle)
 on conflict(id) do update set name=excluded.name,vehicle=excluded.vehicle;
 insert into public.daily_teams(date,team_id,name,vehicle) values(p_date,team,p_name,p_vehicle)
 on conflict(date,team_id) do update set name=excluded.name,vehicle=excluded.vehicle;
 return team;
end $$;
create or replace function public.admin_copy_yesterday(p_date date)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if exists(select 1 from public.daily_teams where date=p_date) then raise exception 'Copy teams onto an empty day; existing teams will not be replaced'; end if;
 if not exists(select 1 from public.daily_teams where date=p_date-1) then raise exception 'Yesterday has no teams to copy'; end if;
 insert into public.daily_teams(date,team_id,name,vehicle,lunch_start)
 select p_date,team_id,name,vehicle,lunch_start from public.daily_teams where date=p_date-1;
 insert into public.daily_team_members(date,person_id,team_id)
 select p_date,m.person_id,m.team_id from public.daily_team_members m join public.people p on p.id=m.person_id where m.date=p_date-1 and p.active;
 update public.daily_teams d set lead_id=y.lead_id from public.daily_teams y,public.people p
 where d.date=p_date and y.date=p_date-1 and d.team_id=y.team_id and p.id=y.lead_id and p.active and p.role='Lead'
 and exists(select 1 from public.daily_team_members m where m.date=p_date and m.team_id=d.team_id and m.person_id=p.id);
end $$;
create or replace function public.admin_assign_job(p_booking uuid,p_team uuid,p_session text,p_service text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 if p_session is not null and p_session not in ('Morning','Midday','Afternoon') then raise exception 'Choose a current session'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 update public.bookings set team_id=p_team,session=p_session,admin_service_id=coalesce(p_service,admin_service_id)
 where id=p_booking and kind='booking' and status<>'cancelled';
 if not found then raise exception 'Active booking not found'; end if;
end $$;
grant update(session_length) on public.admin_services to authenticated;
create policy admin_service_length_update on public.admin_services for update to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create trigger lock_service_lengths before update on public.admin_services for each statement execute function private.lock_schedule();
create function private.sync_service_session_length() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.session_length is distinct from old.session_length then
  update public.bookings b set session_length=new.session_length where b.kind='booking' and b.status not in ('cancelled','completed')
   and b.visit_date>=(now() at time zone 'America/Vancouver')::date and private.job_service(b)=new.id;
 end if; return new;
end $$;
revoke all on function private.sync_service_session_length() from public;
create trigger sync_service_session_length after update on public.admin_services for each row execute function private.sync_service_session_length();
create function public.admin_set_service_length(p_service text,p_length integer)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 update public.admin_services set session_length=p_length where id=p_service;
 if not found then raise exception 'Service not found'; end if;
end $$;
create function public.admin_set_team_lunch(p_date date,p_team uuid,p_start time)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 update public.daily_teams set lunch_start=p_start where date=p_date and team_id=p_team;
 if not found then raise exception 'Team not found for this date'; end if;
end $$;
create or replace function public.admin_set_session_blocks(p_date date,p_team uuid,p_sessions text[],p_blocked boolean,p_note text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 if p_sessions is null or cardinality(p_sessions) not between 1 and 3
  or not p_sessions <@ array['Morning','Midday','Afternoon'] then raise exception 'Choose one to three current sessions'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,session,blocked,internal_note)
 select p_date,coalesce(p_team::text,'all'),p_team,s,p_blocked,coalesce(p_note,'') from (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,internal_note=coalesce(p_note,public.session_blocks.internal_note);
end $$;
revoke all on function public.admin_set_service_length(text,integer),public.admin_set_team_lunch(date,uuid,time) from public;
grant execute on function public.admin_set_service_length(text,integer),public.admin_set_team_lunch(date,uuid,time) to authenticated;
-- Reject a pre-existing overlap at the migration boundary instead of guessing
-- which job to move. Existing Evening records have an empty span and are ignored.
do $$ begin
 if exists(select 1 from public.bookings j cross join lateral unnest(private.job_span(j.session,j.session_length)) occupied(session)
  where j.kind='booking' and j.status<>'cancelled' and j.team_id is not null and j.visit_date>=(now() at time zone 'America/Vancouver')::date
  group by j.visit_date,j.team_id,occupied.session having count(*)>1) then raise exception 'Review overlapping team jobs before applying three-session scheduling'; end if;
end $$;
commit;
```
