# People save fix and strict training dates

Branch: `admin-phase2`. No merge. No SQL applied. No live People records or training dates changed. User revoked live-write testing; all save tests use isolated browser fixtures.

## Cause

Read-only inspection of the live function definitions confirmed `private.refresh_skill_coverage()` executes `delete from public.person_skills;` without a WHERE clause. The trigger runs on skill-tag inserts/updates/deletes, including training-date edits, and database safe-update protection rejects it with DELETE requires a WHERE clause. The person-save RPC's own deletion already filters `person_id=p_id`; the hidden global trigger rebuild is the failing operation.

## Fix for Claude review

New migration `20261204055500_admin_safe_skill_sync_training_validation.sql` replaces the statement-wide rebuild with row-triggered, per-person service-coverage differences. It inserts only missing derived rows and deletes only obsolete rows belonging to a non-null person id. Training-date-only changes skip service coverage rebuilding entirely. Skill/service mapping changes synchronize only people holding the affected skill. No training dates are backfilled or invented.

The person-save RPC rejects a missing person id, validates all selected training dates before mutations, removes only unticked skills for that person, and upserts dates only when changed. Both the RPC and direct-write trigger enforce required, real dates from 2020-01-01 through today's date in America/Vancouver. Database date casting rejects impossible dates. Existing admin-only RLS, permissions, schedule locks and deferred assignment/skill checks remain.

Frontend Save person validates person id and every ticked skill's date before network calls. Date pickers have min/max bounds and clear required/invalid/too-early/future messages in the dialog. Active/Off uses a separate person-id-filtered profile update, so it neither edits skill dates nor gets blocked by historical unknown dates. All selected dates are required when saving the person editor.

## Validation

- Production build passed (32 pages).
- 36 address, booking, roster, training-date and auth-routing unit tests passed.
- Built-site People save fixture tests passed at 1280 and 390 px: required dates, before-2020, future, valid leap day, all selected dates, reload persistence, missing-id stop, and Training date needed disappearing on fixture Ali/Ati cards. Zero external requests occurred.
- Existing training editor tests passed at both sizes: tick/save/edit/untick, historical unknown labels and Active/Off.
- Changed People screens: zero axe WCAG 2.2 AA violations, no horizontal overflow.
- SQL was reviewed, not executed. The backend fix cannot be validated on live while SQL application is forbidden. Claude must review/apply this new migration before the real preview save error is resolved. User will enter actual training dates themselves.

## Files changed

- `src/lib/admin/roster-data.ts`
- `src/lib/admin/roster-model.ts`
- `src/lib/admin/roster-ui.ts`
- `tests/admin-training.test.ts`
- `tests/admin-people-save.browser.cjs`
- `supabase/migrations/20261204055500_admin_safe_skill_sync_training_validation.sql`
- `docs/admin-people-save-fix-report.md`
- `docs/admin-phase2-report.md` and `docs/admin-training-dates-report.md` (latest-update links)

No public booking files, existing migration files, Edge Functions or keys changed.

Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/people

## Full new migration (review only)

```sql
-- REVIEW ONLY. Do not apply in this task. No training dates are backfilled.
begin;
create function private.sync_person_skill_coverage(p_person uuid) returns void
language plpgsql security definer set search_path='' as $$
begin
 if p_person is null then raise exception 'Person ID is missing; skill sync stopped'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.person_skills(person_id,service_id)
 select distinct p_person,s.service_id from public.person_skill_tags t
 join public.skill_services s on s.skill_id=t.skill_id where t.person_id=p_person
 on conflict(person_id,service_id) do nothing;
 delete from public.person_skills ps where ps.person_id=p_person and not exists
 (select 1 from public.person_skill_tags t join public.skill_services s on s.skill_id=t.skill_id
  where t.person_id=p_person and s.service_id=ps.service_id);
end $$;
revoke all on function private.sync_person_skill_coverage(uuid) from public;
drop trigger refresh_person_skill_coverage on public.person_skill_tags;
drop trigger refresh_skill_service_coverage on public.skill_services;
create or replace function private.refresh_skill_coverage() returns trigger
language plpgsql security definer set search_path='' as $$
declare old_person uuid; new_person uuid; old_skill text; new_skill text; affected uuid;
begin
 if TG_TABLE_NAME='person_skill_tags' then
  if TG_OP='UPDATE' then
   if new.person_id=old.person_id and new.skill_id=old.skill_id then return null; end if;
  end if;
  if TG_OP<>'INSERT' then old_person:=old.person_id; end if;
  if TG_OP<>'DELETE' then new_person:=new.person_id; end if;
  if old_person is null and new_person is null then raise exception 'Person ID is missing; skill sync stopped'; end if;
  if old_person is not null then perform private.sync_person_skill_coverage(old_person); end if;
  if new_person is not null and new_person is distinct from old_person then
   perform private.sync_person_skill_coverage(new_person); end if;
 elsif TG_TABLE_NAME='skill_services' then
  if TG_OP<>'INSERT' then old_skill:=old.skill_id; end if;
  if TG_OP<>'DELETE' then new_skill:=new.skill_id; end if;
  for affected in select distinct t.person_id from public.person_skill_tags t
   where t.skill_id in (old_skill,new_skill)
  loop perform private.sync_person_skill_coverage(affected); end loop;
 end if;
 return null;
end $$;
create trigger refresh_person_skill_coverage after insert or update or delete on public.person_skill_tags
 for each row execute function private.refresh_skill_coverage();
create trigger refresh_skill_service_coverage after insert or update or delete on public.skill_services
 for each row execute function private.refresh_skill_coverage();
create or replace function private.require_skill_training_date() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.trained_on is null then raise exception 'Trained on is required for every ticked skill'; end if;
 if new.trained_on<date '2020-01-01' then raise exception 'Trained on cannot be before 2020-01-01'; end if;
 if new.trained_on>(now() at time zone 'America/Vancouver')::date then
  raise exception 'Trained on cannot be in the future'; end if;
 return new;
end $$;
create or replace function public.admin_save_person(p_id uuid,p_name text,p_phone text,p_role text,p_active boolean,
 p_skills text[],p_photo_path text default null,p_training_dates jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare skill text; supplied text; training date;
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 if p_id is null then raise exception 'Person ID is missing. Reload People before saving'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_training_dates is null or jsonb_typeof(p_training_dates)<>'object' then
  raise exception 'Training dates must be an object keyed by skill'; end if;
 if array_position(p_skills,null) is not null then raise exception 'Choose valid skills'; end if;
 -- Validate all selected dates before any profile or skill mutation.
 for skill in select distinct unnest(coalesce(p_skills,'{}'::text[])) loop
  supplied:=p_training_dates->>skill;
  if supplied is null or supplied='' then raise exception 'Trained on is required for every ticked skill'; end if;
  if supplied !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Enter a complete, real Trained on date'; end if;
  begin training:=supplied::date;
  exception when invalid_datetime_format or datetime_field_overflow then
   raise exception 'Enter a complete, real Trained on date'; end;
  if training<date '2020-01-01' then raise exception 'Trained on cannot be before 2020-01-01'; end if;
  if training>(now() at time zone 'America/Vancouver')::date then
   raise exception 'Trained on cannot be in the future'; end if;
 end loop;
 insert into public.staff(id,name,phone,role,active)
 values(p_id,trim(p_name),p_phone,case when p_role='Lead' then 'supervisor' else 'crew' end,p_active)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,active=excluded.active,updated_at=now();
 insert into public.people(id,name,phone,role,active,photo_path) values(p_id,trim(p_name),p_phone,p_role,p_active,p_photo_path)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,
 active=excluded.active,photo_path=excluded.photo_path,updated_at=now();
 -- Only unticked skills for this person are deleted; unchanged rows are retained.
 delete from public.person_skill_tags where person_id=p_id and not(skill_id=any(coalesce(p_skills,'{}'::text[])));
 for skill in select distinct unnest(coalesce(p_skills,'{}'::text[])) loop
  insert into public.person_skill_tags(person_id,skill_id,trained_on)
  values(p_id,skill,(p_training_dates->>skill)::date)
  on conflict(person_id,skill_id) do update set trained_on=excluded.trained_on
   where public.person_skill_tags.trained_on is distinct from excluded.trained_on;
 end loop;
end $$;
-- CREATE OR REPLACE preserves existing grants. Private helpers remain non-public.
-- Admin-only RLS, schedule locks and deferred roster/skill checks remain in force.
commit;
```
