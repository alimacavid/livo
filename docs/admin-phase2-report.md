# LIVO Admin Phase 2 — People, Daily team-up and Schedule

Branch: `admin-phase2`. This rework starts from `93821f6`; the earlier branch history remains intact. **Admin side only in this step. No SQL applied, storage bucket created, real uploads/messages sent, functions/site deployed, or merge performed.** Changes are kept local because pushing this repository automatically starts a Netlify preview deployment.

## Sessions and source hours

Exactly four sessions are available in admin:

| Session | Hours | Source |
|---|---|---|
| Morning | 8:00–10:30 am | `src/data/services.ts`, DAY_TIMES |
| Midday | 11:00 am–1:30 pm | `src/data/services.ts`, DAY_TIMES |
| Afternoon | 2:00–4:30 pm | `src/data/services.ts`, DAY_TIMES |
| Evening | 5:00–8:00 pm | Confirmed by Ali in this chat; services.ts has no Evening window |

The mapping follows the requested names, but **all three turnover ranges differ from their target session's hours**:

| Existing booking window | Hours in services.ts | Admin session |
|---|---|---|
| Early Turnover | 10:00 am–1:00 pm | Morning |
| Standard Turnover | 11:00 am–3:00 pm | Midday |
| Late Turnover | 1:00–4:00 pm | Afternoon |
| Agree a visit time | No hours; “We confirm a suitable time with your quote” | Null / Needs a time until admin chooses |

Morning, Midday, Afternoon and Evening map to themselves. Unknown historical window names also remain unassigned rather than guessing. Original `visit_time` values are retained; session mapping groups the jobs for admin and does not rewrite customer arrival windows. The rounded ranges shown in the reference screenshot are not substituted for the services.ts hours. `services.ts` itself is unchanged.

## People

- `/admin/people` replaces the staff list. `/admin/team` remains a compatibility alias rendering People.
- Cards show photo/initials, name, phone, Lead/Crew, Active/Off switch, verified service skills and days worked. Add/edit and All/Active/Off filters are implemented.
- Skills are tick boxes for all 14 published LIVO sub-services, derived from services.ts. A team's services are the union of its active members' skills; one qualified member is enough for a service.
- Days worked counts distinct dated memberships through today, excluding future roster dates. This is roster history, not attendance/time-clock verification.
- Existing staff rows migrate with the same IDs: manager/supervisor → Lead; crew → Crew. Existing name, phone, active flag, timestamps and crew lead references are retained. Skills start empty for admin verification, not guessed. With no historical rosters, migrated people initially have zero roster days.
- New profile writes mirror legacy `staff` so existing booking crew selection and crew texts continue to work.
- Person photos use the private `admin-people-photos` bucket, 5 MB maximum, JPEG/PNG/WebP. Object policies require an admin JWT; uploads are under a person-ID prefix. Admin-only signed read URLs expire in one hour. No public bucket URLs or service-role keys are used in the browser.

## Daily team-up

- `/admin/team-up`: date picker and previous/next/Today, active Not in a team pool, Off list, coloured team headers, vehicle, members, daily Lead and Can do today service chips.
- Drag people between teams or back to the pool. Every drag also has a tap/keyboard Move person dialog; individual remove buttons return people to the pool.
- A person can belong to at most one team on a date. Lead must be an active Lead who is a member of that day's team.
- Add/edit/remove teams. Names, vehicles, membership and Lead are saved per date. Team identities and their `max_jobs_per_session` setting persist, default 1 (configurable 1–10).
- Copy yesterday is non-destructive: only an empty target date may be copied; active members and still-valid Leads are copied. Jobs and session blocks are not copied. Off people are omitted.
- Removing a team with linked jobs is refused until the jobs are unassigned. A person/skill/Lead change that would invalidate pending/future booked work is refused with a reassign-first message.

## Schedule and booking compatibility

- Day and Week views. Week groups seven dated sections, each with that day's teams as rows and exactly four session columns. Phone always shows one day, with team/session cards stacked.
- Rows show member photos, names, Lead and vehicle. Job cards use service colours and show service/customer/area. Service filtering never reduces the underlying occupancy count.
- Needs a time and No team queues are shown above the grid. The assignment panel offers only teams with the required skill, an active daily Lead, free capacity and no applicable block. Ambiguous legacy services require an explicit service review in that panel.
- New nullable booking columns: `team_id`, `session`; `admin_service_id` records a reviewed service identity for legacy jobs whose original JSON is ambiguous. Structured service identities are backfilled where known.
- Atomic database checks repeat client eligibility and capacity under the existing schedule transaction lock. Cancelled jobs do not occupy a slot; completed jobs still count toward the used slot. Restoring a cancelled/completed job is rechecked.
- Per-team/per-session Block/Unblock, Block day per team, and Block for all teams with session selection and Block/Unblock are implemented. Global blocks also cover teams added later. A local unblock cannot override a global block. Existing jobs stay visible when blocked; blocks prevent new assignments. Internal notes are preserved and editable per cell.
- Existing legacy window blocks migrate to global session blocks using the same mapping. Colliding notes are retained. Dates with all seven old windows blocked also get Evening blocked. Unmapped Agree a visit time rules remain in the untouched legacy table because no session can be inferred; they do not invent a new session block.
- `crew_lead_id` remains the staff/person ID. Team assignment synchronizes it with the dated team's Lead; changing a team's Lead updates linked bookings. Unassigned jobs keep their manually chosen legacy crew lead. Changing a visit date in booking detail clears the old dated team assignment. Changing a session clears an unchanged old agreed start time to avoid showing a stale exact time.
- Booking detail has team/session assignment controls. Today uses the selected session for labels, sorting and lateness (Evening ends at 8 pm); agreed start times still take precedence where applicable. Crew previews and nightly crew digests use the selected session, with a legacy fallback for old rows; no customer confirmation code was changed.
- The old single Teams available control and old window-column admin model are removed. Legacy capacity overrides remain retained in the old rules; they are not guessed onto newly created teams. Legacy window tables/RPC remain for public compatibility. **The new team/session blocks and skill-based capacity are not connected to the public booking UI/API in this step.**

## Sidebar and phone More menu

The existing real LIVO logo, outline icons, active highlight, divider, Soon tags, Ali Javid / Owner and Log out are retained. Logo size is reduced slightly from 130×56 to 120×52. Schedule remains a live link without Soon. Team is replaced in the same position by People (person icon) and Team-up (group icon); both are in the phone More menu. The simpler sidebar in the design references was not adopted. Other sidebar items and the account area remain unchanged.

## Files changed in this rework

- `src/components/admin/Navigation.astro`: People/Team-up links/icons, phone More links, slightly smaller existing logo.
- `src/lib/admin/app.ts`: new admin renderers, booking team controls, session labels on Today, dated team cleared on reschedule.
- `src/lib/admin/model.ts`: booking team/session/service fields and session-aware timing helpers.
- `src/lib/admin/data.ts`: removed obsolete staff-list/global-window settings writers.
- `src/lib/admin/phase2.ts`: retains existing crew preview/send controls; removed old Schedule/Team renderers.
- `src/lib/admin/schedule-model.ts`: removed obsolete window-capacity model.
- `src/lib/admin/roster-model.ts`: pure roster/session/service/eligibility/day-count rules.
- `src/lib/admin/roster-catalog.ts`: service skills and source hours derived from services.ts; approved Evening hours.
- `src/lib/admin/roster-data.ts`: admin-only roster RPCs, private photo storage, dated teams, blocks and assignment; isolated demo fixtures.
- `src/lib/admin/roster-ui.ts`: People, team-up, Schedule, person/team/block/assignment editors and drag/tap controls.
- `src/pages/admin/people.astro`, `src/pages/admin/team-up.astro`: new routes.
- `src/pages/admin/team.astro`: compatibility alias to People.
- `src/styles/admin.css`: new reference-based admin content layouts, service colours and responsive cards; preserved existing shell/sidebar styles except requested logo size and new More links.
- `supabase/migrations/20261203053133_admin_people_skills_photos.sql`: people, skills, staff migration/mirroring, private photo bucket/policies.
- `supabase/migrations/20261203053134_admin_daily_teams.sql`: teams, dated memberships/Leads, roster RPCs and locks.
- `supabase/migrations/20261203053135_admin_team_sessions.sql`: booking columns/session backfill, migrated blocks, assignment/integrity checks, capacity and block RPCs.
- `supabase/functions/_shared/crew-message.ts`, `supabase/functions/crew-next-day/index.ts`: admin crew notifications follow the selected session; not deployed.
- `tests/admin-roster.test.ts`: pure session/skills/eligibility/timing/day-count tests.
- `tests/admin-phase2.browser.cjs`: updated end-to-end admin tests for this model and sidebar preservation.
- `tests/admin-phase2.edge.test.ts`: crew session/legacy fallback regression test added.
- `docs/admin-phase2-report.md`: this report and complete new SQL.

No changes in this rework to `src/pages/book.astro`, `src/lib/api.ts`, `src/data/services.ts`, any files under `public/`, customer-auth, send-booking-confirmation, redirects or public layouts. Earlier migration files remain byte-for-byte unchanged; all database changes here are in the three new migration files.

## Checks

- Production build passes: 32 generated pages including 404. All 31 index routes return HTTP 200.
- Browser/admin TypeScript check passes. Crew Edge Function type checks pass.
- 21 Node tests pass (8 roster/session/timing tests plus 13 existing admin tests). Eight mocked Edge Function tests pass. No real provider calls occur.
- 16 axe WCAG A/AA scans across 1280px and 390px report zero violations and no horizontal overflow: People, person editor, phone More, daily team-up, assignment panel, Schedule day/week, People with photos/skills, booking controls.
- Browser flows cover photo preview, skills, Active/Off filters/toggles, drag and tap moves, team Lead, copy yesterday, one-job capacity, skill-restricted team choices, session selection, crew lead synchronization, individual/global/day blocks, preservation of jobs on blocked cells, notes, service filtering and refusing to deactivate a booked Lead.
- Rendered desktop/phone team-up and Schedule inspected against supplied references. Existing sidebar/account area and requested icon links checked.
- SQL and PL/pgSQL syntax parsed without executing SQL: 29 statements/2 PLpgSQL functions for people, 26/4 for daily teams, 43/9 for sessions. Public-file and earlier-migration diffs checked empty. `git diff --check` passes.

Not run: database application/runtime RLS and Storage tests, live concurrent booking transactions, real private uploads, real SMS delivery, deployed runtime/timezone integration, deployment or merge. These need an isolated Supabase environment when the SQL is authorized for application. The SQL below includes the admin policies, explicit grants/revocations, fixed search paths and transaction locks; it has not been represented as applied or live-verified.

## Questions / decisions

Evening hours and days worked were clarified and implemented. No remaining question blocks this admin rework. The only unmapped legacy block type is Agree a visit time: it has no session, so its old rule is retained rather than assigned to an arbitrary session. If there are such rules in live data, admin should choose the intended session(s) during the later rollout review. Public team/session availability remains explicitly deferred to the next step.

## Full new migration SQL (not applied)

Apply order, when separately authorized: existing Phase 1/Phase 2 prerequisite migrations, then these three files in timestamp order. No earlier migration was rewritten in this rework.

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
