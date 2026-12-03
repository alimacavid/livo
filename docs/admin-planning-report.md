Latest update: [Service needs and job-first team-up](admin-service-needs-report.md).

# Admin planning board and grouped skills

Branch: `admin-phase2`. No merge. No SQL applied or Edge Functions deployed.

People now uses seven initial skills: House cleaning (standard, move-in/out, appliance/detail), Airbnb turnover, Junk removal (all five published Junk services), Post-construction cleaning (both services), Office & strata cleaning (both services), Restaurant & kitchen, and Driver (vehicle skill only). Skill settings on People supports rename/add and service coverage. Existing service selections are promoted to their covering skill; this intentionally broadens that person's coverage to the whole group. Driver never covers a service.

Team-up shows unassigned jobs first, assigned jobs greyed under team names, team cards in the middle, and available people on the right. It stacks on phones. Job summaries show session, service, first name, area and session length. Add/Edit team saves name, vehicle, selected active members and Lead in one transaction. Member choices show photos and skills. Moving a member away from a booked team is rejected if its jobs would lose skill or Lead coverage.

Drag a timed job onto a team to assign it; tap any job to choose team/session. Untimed dragged jobs open the chooser. Missing skill/Lead, blocked sessions, occupied sessions and insufficient consecutive sessions have explicit feedback. Assignment remains checked by the existing database triggers, using derived service coverage from grouped skills. Lunch and multi-session job rules remain intact.

Anonymous admin visits redirect to `/admin/login?next=...`, and successful login returns to the requested admin page/query. Signed-in non-admins go home. Return destinations are restricted to admin paths. Existing fixture mode remains available on non-production hosts.

## Files changed

- `src/lib/admin/auth-routing.ts`
- `src/lib/admin/app.ts`
- `src/lib/admin/data.ts`
- `src/lib/admin/roster-catalog.ts`
- `src/lib/admin/roster-model.ts`
- `src/lib/admin/roster-data.ts`
- `src/lib/admin/roster-ui.ts`
- `src/styles/admin.css`
- `supabase/migrations/20261203071044_admin_grouped_skills_planning.sql`
- `tests/admin-auth-routing.test.ts`
- `tests/admin-auth.browser.cjs`
- `tests/admin-roster.test.ts`
- `tests/admin-phase2.browser.cjs`
- `tests/admin-planning.browser.cjs`
- `docs/admin-planning-report.md`
- `docs/admin-phase2-report.md` (link to this update)

Public booking files, service catalogue, navigation/sidebar and Edge Functions are unchanged.

## Checks

- Production build passed.
- 15 roster/auth routing unit tests passed, including grouped service coverage, Driver exclusion, conflict explanations and redirect validation.
- Browser fixture checks passed at 1280 and 390 px: People skills/settings, photo controls, team creation, jobs board, drag/tap assignment, conflict feedback, Schedule/lunch/multi-session regressions and booking assignment controls.
- Anonymous redirect checks covered all admin routes; mocked admin login returns to the requested dated board; non-admin login goes home; persistence, reload and logout/error checks passed at both sizes.
- Changed screens/dialogs: axe WCAG 2.2 AA zero violations and no horizontal overflow at both sizes. Existing full page-load sweep: 31 routes returned 200.
- Migration reviewed for admin-only RLS/grants, serialized changes, Driver exclusion, deferred integrity checks and atomic team saves. SQL was not executed, so database runtime validation remains pending application of this migration.

The updated live-data preview needs the new migration before its People/team-up data can load. No database changes were made in this task.

## Full new migration SQL (not applied)

```sql
-- REVIEW ONLY. Do not apply in this task.
begin;
create table public.admin_skills (
 id text primary key, name text not null check(length(trim(name)) between 1 and 120)
);
create table public.skill_services (
 skill_id text not null references public.admin_skills(id),
 service_id text not null references public.admin_services(id), primary key(skill_id,service_id),
 check(skill_id<>'driver')
);
create table public.person_skill_tags (
 person_id uuid not null references public.people(id),
 skill_id text not null references public.admin_skills(id), primary key(person_id,skill_id)
);
insert into public.admin_skills values
 ('house','House cleaning'),('airbnb','Airbnb turnover'),('junk','Junk removal'),
 ('construction','Post-construction cleaning'),('office','Office & strata cleaning'),
 ('kitchen','Restaurant & kitchen'),('driver','Driver');
insert into public.skill_services(skill_id,service_id)
 select case division when 'house-cleaning' then 'house' when 'move-cleaning' then 'house'
 when 'detail-cleaning' then 'house' when 'airbnb-cleaning' then 'airbnb'
 when 'junk-removal' then 'junk' when 'construction-cleaning' then 'construction'
 when 'commercial-cleaning' then 'office' when 'restaurant-kitchen-cleaning' then 'kitchen' end,id
 from public.admin_services where division in ('house-cleaning','move-cleaning','detail-cleaning',
 'airbnb-cleaning','junk-removal','construction-cleaning','commercial-cleaning','restaurant-kitchen-cleaning');
-- Preserve existing selections by promoting each selected service to its covering skill.
insert into public.person_skill_tags select distinct p.person_id,s.skill_id
 from public.person_skills p join public.skill_services s on s.service_id=p.service_id;
alter table public.admin_skills enable row level security;
alter table public.skill_services enable row level security;
alter table public.person_skill_tags enable row level security;
revoke all on public.admin_skills,public.skill_services,public.person_skill_tags from anon,authenticated;
grant select,insert,update on public.admin_skills to authenticated;
grant select,insert,delete on public.skill_services,public.person_skill_tags to authenticated;
grant all on public.admin_skills,public.skill_services,public.person_skill_tags to service_role;
create policy admin_skill_catalog on public.admin_skills for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_skill_coverage on public.skill_services for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_person_skill_tags on public.person_skill_tags for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create trigger lock_admin_skills before insert or update or delete on public.admin_skills
 for each statement execute function private.lock_schedule();
create trigger lock_skill_services before insert or update or delete on public.skill_services
 for each statement execute function private.lock_schedule();
create trigger lock_person_skill_tags before insert or update or delete on public.person_skill_tags
 for each statement execute function private.lock_schedule();
-- Existing assignment and deferred roster checks use this derived service coverage.
-- Keeping that relation preserves all current lead, block and span checks.
create function private.refresh_skill_coverage() returns trigger
 language plpgsql security definer set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 delete from public.person_skills;
 insert into public.person_skills(person_id,service_id)
 select distinct p.person_id,s.service_id from public.person_skill_tags p
 join public.skill_services s on s.skill_id=p.skill_id;
 return null;
end $$;
revoke all on function private.refresh_skill_coverage() from public;
create trigger refresh_person_skill_coverage after insert or update or delete on public.person_skill_tags
 for each statement execute function private.refresh_skill_coverage();
create trigger refresh_skill_service_coverage after insert or update or delete on public.skill_services
 for each statement execute function private.refresh_skill_coverage();
delete from public.person_skills;
insert into public.person_skills select distinct p.person_id,s.service_id from public.person_skill_tags p
 join public.skill_services s on s.skill_id=p.skill_id;
revoke insert,delete on public.person_skills from authenticated;
create or replace function public.admin_save_person(p_id uuid,p_name text,p_phone text,p_role text,p_active boolean,p_skills text[],p_photo_path text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.staff(id,name,phone,role,active) values(p_id,trim(p_name),p_phone,case when p_role='Lead' then 'supervisor' else 'crew' end,p_active)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,active=excluded.active,updated_at=now();
 insert into public.people(id,name,phone,role,active,photo_path) values(p_id,trim(p_name),p_phone,p_role,p_active,p_photo_path)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,
 active=excluded.active,photo_path=excluded.photo_path,updated_at=now();
 delete from public.person_skill_tags where person_id=p_id;
 insert into public.person_skill_tags(person_id,skill_id)
 select p_id,s from (select distinct unnest(coalesce(p_skills,'{}'::text[])) s) skills;
end $$;
create function public.admin_save_skill(p_id text,p_name text,p_services text[])
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_id='driver' and cardinality(coalesce(p_services,'{}'::text[]))>0 then
  raise exception 'Driver is a vehicle skill, not a service'; end if;
 insert into public.admin_skills(id,name) values(p_id,trim(p_name))
 on conflict(id) do update set name=excluded.name;
 delete from public.skill_services where skill_id=p_id;
 insert into public.skill_services(skill_id,service_id)
 select p_id,s from (select distinct unnest(coalesce(p_services,'{}'::text[])) s) services;
end $$;
create function public.admin_save_team_plan(p_date date,p_team uuid,p_name text,p_vehicle text,p_members uuid[],p_lead uuid)
returns uuid language plpgsql security invoker set search_path='' as $$
declare team uuid;
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_lead is null or not (p_lead=any(coalesce(p_members,'{}'::uuid[]))) or not exists
 (select 1 from public.people where id=p_lead and active and role='Lead') then
  raise exception 'Pick an active Lead from the selected members'; end if;
 if exists(select 1 from unnest(p_members) m where not exists(select 1 from public.people where id=m and active)) then
  raise exception 'Choose active people only'; end if;
 team:=public.admin_save_daily_team(p_date,p_team,p_name,p_vehicle,1);
 update public.daily_teams set lead_id=null where date=p_date
  and (team_id=team or lead_id=any(p_members));
 delete from public.daily_team_members where date=p_date and (team_id=team or person_id=any(p_members));
 insert into public.daily_team_members(date,team_id,person_id)
 select p_date,team,m from (select distinct unnest(p_members) m) members;
 perform public.admin_set_team_lead(p_date,team,p_lead);
 return team;
end $$;
revoke all on function public.admin_save_skill(text,text,text[]),public.admin_save_team_plan(date,uuid,text,text,uuid[],uuid) from public;
grant execute on function public.admin_save_skill(text,text,text[]),public.admin_save_team_plan(date,uuid,text,text,uuid[],uuid) to authenticated;
commit;
```
