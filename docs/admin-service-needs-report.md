# Service needs and job-first team-up

Branch: `admin-phase2`. Push authorized; no merge, SQL application or function deployment.

## Changes

Service needs is a small settings dialog on Team-up. Each published service has an editable recommended crew size, required skills (including Driver), and vehicle/equipment notes. Defaults are seeded per service identity, including all Junk, Post-construction, and Office/Strata variants:

| Service group | Recommended crew | Required skills | Vehicle/equipment notes |
| --- | --- | --- | --- |
| Standard House Cleaning | 2 | House cleaning | Minivan |
| Move-In/Move-Out | 3 | House cleaning | Minivan |
| Airbnb Turnover | 2 | Airbnb turnover | Minivan |
| Appliance & Detail | 1 | House cleaning | Steamer |
| All Junk Removal services | 2 | Junk removal + Driver | Sprinter |
| Both Post-construction services | 3 | Post-construction cleaning | Minivan |
| Restaurant & Kitchen | 2 | Restaurant & kitchen | Steamer |
| Office & Strata | 2 | Office & strata cleaning | Minivan |

Add team starts with For job, listing the chosen date's unassigned, non-cancelled, non-completed bookings. Clicking an unassigned job opens the same dialog with that job selected. Assigned cards keep their assignment chooser. Needs update as members are ticked, with a recommendation for crew shortages and explicit met/missing text for every required skill, service coverage and chosen active Lead. Vehicle/equipment notes guide the admin; the application does not claim to know equipment availability. Starting sessions respect service length and all-team blocks. The admin reviews vehicle and session before saving.

Auto team-up is available on each unassigned job and inside the dialog. It selects active people not already in any team for that date, finds a combination covering every required skill, service coverage and Lead, then fills the recommended crew. It handles cases where a greedy selection would miss a valid combination. Suggestions are editable and cause no writes. Crew shortages are advisory and display “X more person/people recommended”. Required skills, service coverage and active Lead remain hard requirements. When a qualified crew is below the recommendation, the submit button becomes “Assign anyway”. Existing-team assignment uses the same warning and button, and drag assignment opens that chooser for understaffed teams rather than assigning silently.

New database RPC saves the team, members, Lead and assignment in one transaction under the existing schedule lock. A stale job, newly rostered member, missing need, block or overlap fails the transaction. Existing database assignment/span/Lead checks remain in place. New triggers enforce all required skills on assignments and affected future roster/settings edits. Cancelled, completed and retired Evening jobs remain exempt. Seeded defaults do not rewrite or reassign existing jobs. Existing teams' Can do today respects required skills as well as service coverage; crew size is advisory.

## Files changed

- `src/lib/admin/roster-catalog.ts`
- `src/lib/admin/roster-model.ts`
- `src/lib/admin/roster-data.ts`
- `src/lib/admin/roster-ui.ts`
- `src/styles/admin.css`
- `supabase/migrations/20261203073610_admin_service_needs_job_teamup.sql`
- `tests/admin-auto-team.test.ts`
- `tests/admin-planning.browser.cjs`
- `tests/admin-phase2.browser.cjs`
- `docs/admin-service-needs-report.md`
- `docs/admin-phase2-report.md` and `docs/admin-planning-report.md` (latest-update links)

Public booking files, service prices/catalogue, admin navigation and Edge Functions are unchanged. Previously applied migrations are unchanged.

## Validation

- Production build passed (32 pages).
- 20 roster, automatic-team and auth-routing unit tests passed.
- Built-site fixture browser checks passed at 1280 and 390 px: settings/defaults, job-first creation, all met/missing needs, editing suggestions, successful understaffed creation and existing-team assignment via Assign anyway, unavailable people, missing Driver/Lead/counts, session selection/blocks and saved team/job/crew-lead consistency.
- Schedule, People, booking controls, multi-session cards and lunch regression suite passed at both sizes; 31 index routes returned 200.
- Changed screens/dialogs: zero axe WCAG 2.2 AA violations and no horizontal overflow. Development-toolbar overlap in an early scan was eliminated by checking the production build, where that toolbar is absent.
- Migration reviewed for admin-only RLS/grants, serialized writes, atomic creation and deferred checks. SQL was not applied or executed; live database runtime validation is pending this new migration.

The live-data preview needs this new migration before loading service-needs data. Earlier migrations must not be reapplied.

## Crew-size warning revision

The existing, unapplied migration was edited in place. `private.assert_service_needs` no longer reads or compares crew counts and raises only for required skill gaps. `private.check_affected_service_needs` calls that skill-only assertion, so roster and settings edits never fail due to headcount. Default crew numbers are retained as recommendations. No extra migration was added.

## Full updated SQL (not applied)

```sql
-- REVIEW ONLY. Do not apply in this task.
begin;
create table public.service_needs (
 service_id text primary key references public.admin_services(id),
 crew_size integer not null default 1 check(crew_size between 1 and 50),
 equipment_notes text not null default '' check(length(equipment_notes)<=2000)
);
create table public.service_required_skills (
 service_id text not null references public.service_needs(service_id),
 skill_id text not null references public.admin_skills(id), primary key(service_id,skill_id)
);
insert into public.service_needs(service_id,crew_size,equipment_notes)
 select id,case when division='detail-cleaning' then 1
 when division in ('move-cleaning','construction-cleaning') then 3 else 2 end,
 case when division='junk-removal' then 'Sprinter'
 when division in ('detail-cleaning','restaurant-kitchen-cleaning') then 'Steamer' else 'Minivan' end
 from public.admin_services;
insert into public.service_required_skills(service_id,skill_id)
 select id,case when division in ('house-cleaning','move-cleaning','detail-cleaning') then 'house'
 when division='airbnb-cleaning' then 'airbnb' when division='junk-removal' then 'junk'
 when division='construction-cleaning' then 'construction' when division='commercial-cleaning' then 'office'
 when division='restaurant-kitchen-cleaning' then 'kitchen' end
 from public.admin_services where division in ('house-cleaning','move-cleaning','detail-cleaning','airbnb-cleaning',
 'junk-removal','construction-cleaning','commercial-cleaning','restaurant-kitchen-cleaning');
insert into public.service_required_skills select id,'driver' from public.admin_services where division='junk-removal';
alter table public.service_needs enable row level security;
alter table public.service_required_skills enable row level security;
revoke all on public.service_needs,public.service_required_skills from anon,authenticated;
grant select,insert,update on public.service_needs to authenticated;
grant select,insert,delete on public.service_required_skills to authenticated;
grant all on public.service_needs,public.service_required_skills to service_role;
create policy admin_service_needs on public.service_needs for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_required_skills on public.service_required_skills for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create trigger lock_service_needs before insert or update or delete on public.service_needs
 for each statement execute function private.lock_schedule();
create trigger lock_required_skills before insert or update or delete on public.service_required_skills
 for each statement execute function private.lock_schedule();
create function private.assert_service_needs(b public.bookings) returns void
 language plpgsql security definer set search_path='' as $$
declare svc text; missing text;
begin
 if b.kind<>'booking' or b.status in ('cancelled','completed') or b.team_id is null or b.session is null or b.session='Evening' then return; end if;
 svc:=private.job_service(b);
 -- Crew size is advisory. Only required skill gaps raise errors here.
 select string_agg(s.name,', ' order by s.name) into missing from public.service_required_skills r
 join public.admin_skills s on s.id=r.skill_id where r.service_id=svc and not exists
 (select 1 from public.daily_team_members m join public.people p on p.id=m.person_id
 join public.person_skill_tags t on t.person_id=p.id where m.date=b.visit_date and m.team_id=b.team_id and p.active and t.skill_id=r.skill_id);
 if missing is not null then raise exception 'Required skills missing: %',missing; end if;
end $$;
revoke all on function private.assert_service_needs(public.bookings) from public;
create function private.enforce_service_needs() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' then
  if new.team_id is not distinct from old.team_id and new.session is not distinct from old.session
   and new.visit_date is not distinct from old.visit_date and new.admin_service_id is not distinct from old.admin_service_id
   and new.division is not distinct from old.division and new.sub_service is not distinct from old.sub_service
   and new.items is not distinct from old.items and new.kind is not distinct from old.kind
   and new.session_length is not distinct from old.session_length and new.status is not distinct from old.status then return new; end if;
 end if;
 perform private.assert_service_needs(new);
 return new;
end $$;
revoke all on function private.enforce_service_needs() from public;
-- Runs after enforce_team_assignment has normalized the service/session/span.
create trigger enforce_z_service_needs before insert or update on public.bookings
 for each row execute function private.enforce_service_needs();
-- Recheck affected future work only. Existing assignments are not changed by seeding.
create function private.check_affected_service_needs() returns trigger
 language plpgsql security definer set search_path='' as $$
declare prev_row jsonb; next_row jsonb; b public.bookings;
begin
 if TG_OP<>'INSERT' then prev_row:=to_jsonb(old); end if;
 if TG_OP<>'DELETE' then next_row:=to_jsonb(new); end if;
 for b in select j.* from public.bookings j where j.kind='booking' and j.status not in ('cancelled','completed')
 and j.team_id is not null and j.session in ('Morning','Midday','Afternoon')
 and j.visit_date>=(now() at time zone 'America/Vancouver')::date and (
  (TG_TABLE_NAME in ('service_needs','service_required_skills') and private.job_service(j) in (prev_row->>'service_id',next_row->>'service_id'))
  or (TG_TABLE_NAME='daily_team_members' and ((j.visit_date::text=prev_row->>'date' and j.team_id::text=prev_row->>'team_id')
   or (j.visit_date::text=next_row->>'date' and j.team_id::text=next_row->>'team_id')))
  or (TG_TABLE_NAME in ('people','person_skill_tags') and exists(select 1 from public.daily_team_members m
   where m.date=j.visit_date and m.team_id=j.team_id and m.person_id::text in
   (prev_row->>'person_id',next_row->>'person_id',prev_row->>'id',next_row->>'id'))))
 loop perform private.assert_service_needs(b); end loop;
 return null;
end $$;
revoke all on function private.check_affected_service_needs() from public;
create constraint trigger needs_members_check after insert or update or delete on public.daily_team_members
 deferrable initially deferred for each row execute function private.check_affected_service_needs();
create constraint trigger needs_people_check after update on public.people
 deferrable initially deferred for each row execute function private.check_affected_service_needs();
create constraint trigger needs_skills_check after insert or update or delete on public.person_skill_tags
 deferrable initially deferred for each row execute function private.check_affected_service_needs();
create constraint trigger needs_settings_check after insert or update or delete on public.service_needs
 deferrable initially deferred for each row execute function private.check_affected_service_needs();
create constraint trigger needs_required_check after insert or update or delete on public.service_required_skills
 deferrable initially deferred for each row execute function private.check_affected_service_needs();
create function public.admin_save_service_needs(p_service text,p_crew integer,p_skills text[],p_notes text)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.service_needs(service_id,crew_size,equipment_notes) values(p_service,p_crew,coalesce(p_notes,''))
 on conflict(service_id) do update set crew_size=excluded.crew_size,equipment_notes=excluded.equipment_notes;
 delete from public.service_required_skills where service_id=p_service;
 insert into public.service_required_skills select p_service,s from (select distinct unnest(coalesce(p_skills,'{}'::text[])) s) skills;
end $$;
create function public.admin_create_job_team(p_booking uuid,p_date date,p_session text,p_service text,p_name text,p_vehicle text,p_members uuid[],p_lead uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare b public.bookings; team uuid;
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 select * into b from public.bookings where id=p_booking for update;
 if not found or b.kind<>'booking' or b.status in ('cancelled','completed') or b.team_id is not null or b.visit_date<>p_date then
  raise exception 'This job changed. Reload the planning board'; end if;
 if p_session is null or p_session not in ('Morning','Midday','Afternoon') then raise exception 'Pick a current session'; end if;
 if exists(select 1 from public.daily_team_members m where m.date=b.visit_date and m.person_id=any(p_members)) then
  raise exception 'A selected person is already in another team for this date'; end if;
 team:=public.admin_save_team_plan(b.visit_date,null,p_name,p_vehicle,p_members,p_lead);
 perform public.admin_assign_job(b.id,team,p_session,p_service);
 return team;
end $$;
revoke all on function public.admin_save_service_needs(text,integer,text[],text),public.admin_create_job_team(uuid,date,text,text,text,text,uuid[],uuid) from public;
grant execute on function public.admin_save_service_needs(text,integer,text[],text),public.admin_create_job_team(uuid,date,text,text,text,text,uuid[],uuid) to authenticated;
commit;
```
