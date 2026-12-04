-- REVIEW ONLY. Do not apply in this task.
begin;
-- Preserve known skills; historical dates remain unknown rather than fabricated.
alter table public.person_skill_tags add column trained_on date;
grant update(trained_on) on public.person_skill_tags to authenticated;
create function private.require_skill_training_date() returns trigger
language plpgsql security invoker set search_path='' as $$
begin
 if new.trained_on is null then raise exception 'Choose a Trained on date for each ticked skill'; end if;
 return new;
end $$;
revoke all on function private.require_skill_training_date() from public;
create trigger require_skill_training_date before insert or update on public.person_skill_tags
 for each row execute function private.require_skill_training_date();
-- Replace the old signature to avoid ambiguous PostgREST overload resolution.
drop function public.admin_save_person(uuid,text,text,text,boolean,text[],text);
create function public.admin_save_person(p_id uuid,p_name text,p_phone text,p_role text,p_active boolean,
 p_skills text[],p_photo_path text default null,p_training_dates jsonb default '{}'::jsonb)
returns void language plpgsql security invoker set search_path='' as $$
declare skill text; supplied text; training date;
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_training_dates is null or jsonb_typeof(p_training_dates)<>'object' then
  raise exception 'Training dates must be an object keyed by skill'; end if;
 insert into public.staff(id,name,phone,role,active)
 values(p_id,trim(p_name),p_phone,case when p_role='Lead' then 'supervisor' else 'crew' end,p_active)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,active=excluded.active,updated_at=now();
 insert into public.people(id,name,phone,role,active,photo_path) values(p_id,trim(p_name),p_phone,p_role,p_active,p_photo_path)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,
 active=excluded.active,photo_path=excluded.photo_path,updated_at=now();
 delete from public.person_skill_tags where person_id=p_id and not(skill_id=any(coalesce(p_skills,'{}'::text[])));
 for skill in select distinct unnest(coalesce(p_skills,'{}'::text[])) loop
  supplied:=p_training_dates->>skill;
  if supplied is not null then
   if supplied !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Choose a valid Trained on date'; end if;
   training:=supplied::date;
  else training:=null; end if;
  if exists(select 1 from public.person_skill_tags where person_id=p_id and skill_id=skill) then
   -- Ordinary profile/status edits keep historical unknown dates intact.
   -- The People skill editor requires dates for every selected skill.
   if training is not null then
    update public.person_skill_tags set trained_on=training where person_id=p_id and skill_id=skill
     and trained_on is distinct from training;
   end if;
  else
   if training is null then raise exception 'Choose a Trained on date for each newly ticked skill'; end if;
   insert into public.person_skill_tags(person_id,skill_id,trained_on) values(p_id,skill,training);
  end if;
 end loop;
end $$;
revoke all on function public.admin_save_person(uuid,text,text,text,boolean,text[],text,jsonb) from public;
grant execute on function public.admin_save_person(uuid,text,text,text,boolean,text[],text,jsonb) to authenticated;
-- Existing person_skill_tags admin-only RLS, schedule locks and skill checks remain.
commit;
