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
