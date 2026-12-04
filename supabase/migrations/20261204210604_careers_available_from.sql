-- REVIEW ONLY for Claude. Do not apply in this task.
begin;
alter table public.people add column available_from date;
comment on column public.people.available_from is 'Earliest stated work start date; null means not specified. Preserve on VORX export.';

create or replace function public.careers_create_draft(p_id uuid,p_hash text,p_profile jsonb,p_resume_ext text,p_photo_ext text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing public.team_applications; person uuid; resume text; photo text; start_date date; today date := (now() at time zone 'America/Vancouver')::date;
begin
 perform private.require_careers_service();
 perform pg_catalog.pg_advisory_xact_lock(hashtextextended(p_id::text,8173));
 select * into existing from public.team_applications where id=p_id for update;
 if found then
  if existing.payload_hash<>p_hash then raise exception 'Submission ID already used'; end if;
  return to_jsonb(existing);
 end if;
 if p_resume_ext not in ('pdf','doc','docx') or (p_photo_ext is not null and p_photo_ext not in ('jpg','png','webp')) then raise exception 'Invalid upload type'; end if;
 if p_profile->>'consent' is distinct from 'true' then raise exception 'Consent required'; end if;
 if nullif(p_profile->>'available_from','') is not null then
  if (p_profile->>'available_from') !~ '^[0-9]{4}-[0-9]{2}-[0-9]{2}$' then raise exception 'Choose a complete start date';end if;
  begin start_date:=(p_profile->>'available_from')::date;exception when datetime_field_overflow or invalid_datetime_format then raise exception 'Choose a real start date';end;
  if start_date<today or start_date>(today+interval '6 months')::date then raise exception 'Choose a start date from today to six months from today';end if;
 end if;
 person:=gen_random_uuid();resume:=person::text||'/'||p_id::text||'/resume.'||p_resume_ext;
 if p_photo_ext is not null then photo:=person::text||'/'||p_id::text||'/photo.'||p_photo_ext; end if;
 insert into public.staff(id,name,phone,role,active) values(person,trim(p_profile->>'name'),p_profile->>'phone','crew',false);
 insert into public.people(id,name,phone,role,active,status,source,email,city,availability,has_vehicle,has_drivers_license,available_from)
 values(person,trim(p_profile->>'name'),p_profile->>'phone','Crew',false,'applicant','careers_page',p_profile->>'email',p_profile->>'city',p_profile->'availability',(p_profile->>'has_vehicle')::boolean,(p_profile->>'has_drivers_license')::boolean,start_date);
 insert into public.team_applications(id,person_id,payload_hash,claimed_skills,note,resume_path,photo_path,consent_version,consent_text)
 values(p_id,person,p_hash,array(select jsonb_array_elements_text(p_profile->'skills')),p_profile->>'note',resume,photo,'careers-2026-12-v1',
 'LIVO will store your application, resume and photo to review your application. We delete it on request or if you''re not hired within 12 months.') returning * into existing;
 return to_jsonb(existing);
end $$;
revoke all on function public.careers_create_draft(uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.careers_create_draft(uuid,text,jsonb,text,text) to service_role;

commit;
