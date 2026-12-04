-- REVIEW ONLY. Do not apply until Claude reviews the matching Edge Functions.
begin;
alter table public.people
 add column email text not null default '' check(length(email)<=200),
 add column city text not null default '' check(length(city)<=120),
 add column status text not null default 'staff' check(status in ('staff','applicant')),
 add column source text not null default 'livo_staff' check(source in ('livo_staff','careers_page','vorx')),
 add column availability jsonb not null default '{"days":[],"sessions":[]}',
 add column has_vehicle boolean not null default false,
 add column has_drivers_license boolean not null default false;
alter table public.people add constraint team_availability_shape check(
 jsonb_typeof(availability)='object' and availability ?& array['days','sessions']
 and availability-'days'-'sessions'='{}'::jsonb
 and jsonb_typeof(availability->'days')='array' and jsonb_typeof(availability->'sessions')='array'
 and availability <@ '{"days":["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],"sessions":["Morning","Midday","Afternoon"]}'::jsonb
 and jsonb_array_length(availability->'days')<=7 and jsonb_array_length(availability->'sessions')<=3);
alter table public.people add constraint applicants_inactive check(status<>'applicant' or not active);

create table public.team_applications (
 id uuid primary key,
 person_id uuid not null unique references public.people(id) on delete cascade,
 payload_hash text not null check(payload_hash ~ '^[0-9a-f]{64}$'),
 claimed_skills text[] not null default '{}' check(claimed_skills <@ array['house','airbnb','junk','construction','office','kitchen','driver']::text[]),
 note text not null default '' check(length(note)<=2000),
 resume_path text not null,
 photo_path text,
 promotion_photo_path text,
 consent_version text not null,
 consent_text text not null,
 consent_at timestamptz not null default now(),
 created_at timestamptz not null default now(),
 ready_at timestamptz,
 approved_at timestamptz,
 processing_action text check(processing_action in ('approve','delete')),
 processing_token uuid,
 processing_at timestamptz,
 deletion_reason text check(deletion_reason in ('rejected','expired','requested','upload_failed')),
 check(resume_path like person_id::text||'/'||id::text||'/%'),
 check(photo_path is null or photo_path like person_id::text||'/'||id::text||'/%'),
 check(promotion_photo_path is null or promotion_photo_path like person_id::text||'/careers-'||id::text||'.%')
);
create index team_applications_retention on public.team_applications(created_at) where approved_at is null;
create table public.careers_alert_events (
 application_id uuid not null references public.team_applications(id) on delete cascade,
 channel text not null check(channel in ('sms','email')),
 state text not null check(state in ('sending','sent','failed','unknown')),
 attempted_at timestamptz not null default now(), sent_at timestamptz,
 error_code text,
 primary key(application_id,channel)
);
alter table public.team_applications enable row level security;
alter table public.careers_alert_events enable row level security;
revoke all on public.team_applications,public.careers_alert_events from anon,authenticated;
grant select on public.team_applications,public.careers_alert_events to authenticated;
grant all on public.team_applications,public.careers_alert_events to service_role;
create policy admin_application_read on public.team_applications for select to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_application_alert_read on public.careers_alert_events for select to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin');

insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('careers-private','careers-private',false,5242880,array['application/pdf','application/msword','application/vnd.openxmlformats-officedocument.wordprocessingml.document','image/jpeg','image/png','image/webp']);
create policy admin_careers_files_read on storage.objects for select to authenticated
 using(bucket_id='careers-private' and (select auth.jwt()->'app_metadata'->>'role')='admin');
-- No anon/authenticated upload or delete policy. Only reviewed Edge Functions write this bucket.

create table private.careers_rate_limits(key text primary key,window_start timestamptz not null,attempts integer not null);
alter table private.careers_rate_limits enable row level security;
revoke all on private.careers_rate_limits from public,anon,authenticated;
create function private.require_careers_service() returns void language plpgsql set search_path='' as $$
begin if (select auth.role()) is distinct from 'service_role' then
 raise exception using errcode='42501',message='Service role required'; end if; end $$;
revoke all on function private.require_careers_service() from public,anon,authenticated;
create function public.careers_consume_limit(p_key text,p_limit integer,p_seconds integer) returns boolean
language plpgsql security definer set search_path='' as $$
declare allowed boolean;
begin
 perform private.require_careers_service();
 if length(p_key)>128 or p_limit not between 1 and 1000 or p_seconds not between 60 and 86400 then raise exception 'Invalid rate limit'; end if;
 insert into private.careers_rate_limits as r(key,window_start,attempts) values(p_key,now(),1)
 on conflict(key) do update set
 attempts=case when r.window_start<=now()-make_interval(secs=>p_seconds) then 1 else least(r.attempts+1,p_limit+1) end,
 window_start=case when r.window_start<=now()-make_interval(secs=>p_seconds) then now() else r.window_start end
 returning attempts<=p_limit into allowed;
 return allowed;
end $$;
revoke all on function public.careers_consume_limit(text,integer,integer) from public,anon,authenticated;
grant execute on function public.careers_consume_limit(text,integer,integer) to service_role;

create function public.careers_create_draft(p_id uuid,p_hash text,p_profile jsonb,p_resume_ext text,p_photo_ext text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare existing public.team_applications; person uuid; resume text; photo text;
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
 person:=gen_random_uuid();resume:=person::text||'/'||p_id::text||'/resume.'||p_resume_ext;
 if p_photo_ext is not null then photo:=person::text||'/'||p_id::text||'/photo.'||p_photo_ext; end if;
 insert into public.staff(id,name,phone,role,active) values(person,trim(p_profile->>'name'),p_profile->>'phone','crew',false);
 insert into public.people(id,name,phone,role,active,status,source,email,city,availability,has_vehicle,has_drivers_license)
 values(person,trim(p_profile->>'name'),p_profile->>'phone','Crew',false,'applicant','careers_page',p_profile->>'email',p_profile->>'city',p_profile->'availability',(p_profile->>'has_vehicle')::boolean,(p_profile->>'has_drivers_license')::boolean);
 insert into public.team_applications(id,person_id,payload_hash,claimed_skills,note,resume_path,photo_path,consent_version,consent_text)
 values(p_id,person,p_hash,array(select jsonb_array_elements_text(p_profile->'skills')),p_profile->>'note',resume,photo,'careers-2026-12-v1',
 'LIVO will store your application, resume and photo to review your application. We delete it on request or if you''re not hired within 12 months.') returning * into existing;
 return to_jsonb(existing);
end $$;
revoke all on function public.careers_create_draft(uuid,text,jsonb,text,text) from public,anon,authenticated;
grant execute on function public.careers_create_draft(uuid,text,jsonb,text,text) to service_role;

create function public.careers_complete_upload(p_id uuid,p_hash text) returns void
language plpgsql security definer set search_path='' as $$
declare app public.team_applications;
begin
 perform private.require_careers_service();select * into app from public.team_applications where id=p_id and payload_hash=p_hash for update;
 if not found or app.processing_action is not null then raise exception 'Application unavailable'; end if;
 if not exists(select 1 from storage.objects where bucket_id='careers-private' and name=app.resume_path)
 or (app.photo_path is not null and not exists(select 1 from storage.objects where bucket_id='careers-private' and name=app.photo_path)) then raise exception 'Uploads incomplete'; end if;
 update public.team_applications set ready_at=coalesce(ready_at,now()) where id=p_id;
end $$;
revoke all on function public.careers_complete_upload(uuid,text) from public,anon,authenticated;
grant execute on function public.careers_complete_upload(uuid,text) to service_role;

create function public.careers_claim_action(p_id uuid,p_action text,p_token uuid,p_reason text default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare app public.team_applications;
begin
 perform private.require_careers_service();select * into app from public.team_applications where id=p_id for update;
 if not found then return null; end if;
 if app.approved_at is not null then
  if p_action='approve' then return to_jsonb(app); end if;
  raise exception 'This person is hired; do not reject their application';
 end if;
 if p_action='delete' and (exists(select 1 from public.bookings where crew_lead_id=app.person_id) or exists(select 1 from public.daily_team_members where person_id=app.person_id)) then raise exception 'Applicant has work history; review before deletion'; end if;
 if p_action not in ('approve','delete') or (p_action='approve' and app.ready_at is null) then raise exception 'Application not ready'; end if;
 if app.processing_action is not null and app.processing_action<>p_action and app.processing_at>now()-interval '15 minutes' then raise exception 'Application is being processed. Retry later';end if;
 if app.processing_token is distinct from p_token and app.processing_at>now()-interval '15 minutes' then raise exception 'Application is being processed. Retry later'; end if;
 if app.processing_action='delete' and p_action='approve' then raise exception 'Deletion already requested'; end if;
 update public.team_applications set processing_action=p_action,processing_token=p_token,processing_at=now(),promotion_photo_path=case when p_action='approve' and photo_path is not null then person_id::text||'/careers-'||id::text||'.'||split_part(photo_path,'.',2) else promotion_photo_path end,deletion_reason=case when p_action='delete' then coalesce(deletion_reason,p_reason) else deletion_reason end where id=p_id returning * into app;
 return to_jsonb(app);
end $$;
revoke all on function public.careers_claim_action(uuid,text,uuid,text) from public,anon,authenticated;
grant execute on function public.careers_claim_action(uuid,text,uuid,text) to service_role;

create function public.careers_finish_approval(p_id uuid,p_token uuid,p_photo_path text default null) returns uuid
language plpgsql security definer set search_path='' as $$
declare app public.team_applications;
begin
 perform private.require_careers_service();select * into app from public.team_applications where id=p_id for update;
 if app.approved_at is not null then return app.person_id; end if;
 if app.id is null or app.processing_action<>'approve' or app.processing_token is distinct from p_token then raise exception 'Approval expired'; end if;
 update public.people set status='staff',role='Crew',active=false,photo_path=p_photo_path,updated_at=now() where id=app.person_id;
 update public.team_applications set approved_at=now(),processing_action=null,processing_token=null,processing_at=null where id=p_id;
 return app.person_id;
end $$;
revoke all on function public.careers_finish_approval(uuid,uuid,text) from public,anon,authenticated;
grant execute on function public.careers_finish_approval(uuid,uuid,text) to service_role;

create function public.careers_finish_deletion(p_id uuid,p_token uuid) returns void
language plpgsql security definer set search_path='' as $$
declare app public.team_applications;
begin
 perform private.require_careers_service();select * into app from public.team_applications where id=p_id for update;
 if not found then return; end if;
 if app.approved_at is not null or app.processing_action<>'delete' or app.processing_token is distinct from p_token then raise exception 'Deletion unavailable'; end if;
 if exists(select 1 from public.bookings where crew_lead_id=app.person_id) or exists(select 1 from public.daily_team_members where person_id=app.person_id) then raise exception 'Applicant has work history. Review before deletion'; end if;
 -- Edge removes Storage objects first. Keep metadata until every removal succeeds.
 if exists(select 1 from storage.objects where bucket_id='careers-private' and name in (app.resume_path,app.photo_path))
 or exists(select 1 from storage.objects where bucket_id='admin-people-photos' and name=app.promotion_photo_path)
 or exists(select 1 from storage.objects o join public.people p on p.photo_path=o.name where p.id=app.person_id and o.bucket_id='admin-people-photos') then raise exception 'Private files still need deletion'; end if;
 delete from public.person_skill_tags where person_id=app.person_id;
 delete from public.person_skills where person_id=app.person_id;
 delete from public.people where id=app.person_id;
 delete from public.staff where id=app.person_id;
end $$;
revoke all on function public.careers_finish_deletion(uuid,uuid) from public,anon,authenticated;
grant execute on function public.careers_finish_deletion(uuid,uuid) to service_role;

create function public.admin_save_team_person(p_person jsonb) returns void
language plpgsql security invoker set search_path='' as $$
declare person uuid; existing public.people;
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 person:=(p_person->>'id')::uuid;if person is null then raise exception 'Person ID required'; end if;
 select * into existing from public.people where id=person;
 if existing.status='applicant' then raise exception 'Approve this applicant before editing staff details'; end if;
 perform public.admin_save_person(person,p_person->>'name',p_person->>'phone',p_person->>'role',(p_person->>'active')::boolean,
  array(select jsonb_array_elements_text(p_person->'skills')),p_person->>'photo_path',coalesce(p_person->'training_dates','{}'::jsonb));
 update public.people set email=coalesce(p_person->>'email',''),city=coalesce(p_person->>'city',''),source=coalesce(p_person->>'source','livo_staff'),
 availability=coalesce(p_person->'availability','{"days":[],"sessions":[]}'::jsonb),has_vehicle=coalesce((p_person->>'has_vehicle')::boolean,false),has_drivers_license=coalesce((p_person->>'has_drivers_license')::boolean,false),updated_at=now() where id=person;
end $$;
revoke all on function public.admin_save_team_person(jsonb) from public,anon;
grant execute on function public.admin_save_team_person(jsonb) to authenticated;

create function private.require_applicant_training() returns trigger language plpgsql security definer set search_path='' as $$
declare person uuid; profile public.people;
begin
 if TG_TABLE_NAME='people' then person:=new.id;elsif TG_OP='DELETE' then person:=old.person_id;else person:=new.person_id;end if;
 select * into profile from public.people where id=person;
 if profile.active and (profile.source='careers_page' or exists(select 1 from public.team_applications where person_id=person)) and not exists(select 1 from public.person_skill_tags where person_id=person and trained_on between date '2020-01-01' and (now() at time zone 'America/Vancouver')::date) then
  raise exception 'Add LIVO training dates before activating this person for jobs'; end if;
 return null;
end $$;
revoke all on function private.require_applicant_training() from public;
create constraint trigger careers_training_profile after insert or update on public.people deferrable initially deferred for each row execute function private.require_applicant_training();
create constraint trigger careers_training_skills after insert or update or delete on public.person_skill_tags deferrable initially deferred for each row execute function private.require_applicant_training();
create table public.team_photo_cleanup(path text primary key,queued_at timestamptz not null default now());
alter table public.team_photo_cleanup enable row level security;
revoke all on public.team_photo_cleanup from public,anon,authenticated;
grant all on public.team_photo_cleanup to service_role;
-- Register a staff upload before Storage writes, so failed profile saves cannot orphan files.
-- Maintenance waits an hour and skips currently referenced paths.
create function public.admin_prepare_team_photo(p_person uuid,p_path text) returns void
language plpgsql security definer set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required';end if;
 if not exists(select 1 from public.people where id=p_person) or p_path !~ ('^'||p_person::text||'/[0-9a-f-]{36}[.](jpg|png|webp)$') then raise exception 'Invalid private photo upload path';end if;
 insert into public.team_photo_cleanup(path) values(p_path) on conflict do nothing;
end $$;
revoke all on function public.admin_prepare_team_photo(uuid,text) from public,anon;
grant execute on function public.admin_prepare_team_photo(uuid,text) to authenticated;
create function private.queue_old_team_photo() returns trigger language plpgsql security definer set search_path='' as $$
begin
 if TG_OP='UPDATE' then if new.photo_path is not distinct from old.photo_path then return null; end if; end if;
 if old.photo_path is not null then insert into public.team_photo_cleanup(path) values(old.photo_path) on conflict do nothing; end if;
 return null;
end $$;
revoke all on function private.queue_old_team_photo() from public;
create trigger queue_old_team_photo after update of photo_path or delete on public.people for each row execute function private.queue_old_team_photo();
create function public.careers_cleanup_limits() returns void language plpgsql security definer set search_path='' as $$
begin perform private.require_careers_service();delete from private.careers_rate_limits where window_start<now()-interval '2 days';end $$;
revoke all on function public.careers_cleanup_limits() from public,anon,authenticated;
grant execute on function public.careers_cleanup_limits() to service_role;
create function public.careers_retention_candidates() returns setof public.team_applications language plpgsql security definer set search_path='' as $$
begin perform private.require_careers_service();return query select * from public.team_applications
 where approved_at is null and (processing_action='delete' or (ready_at is null and created_at<now()-interval '1 hour') or created_at<=now()-interval '12 months')
 and (processing_action is distinct from 'approve' or processing_at<now()-interval '15 minutes') order by created_at limit 50;end $$;
revoke all on function public.careers_retention_candidates() from public,anon,authenticated;
grant execute on function public.careers_retention_candidates() to service_role;
create function public.careers_alert_candidates() returns setof public.team_applications language plpgsql security definer set search_path='' as $$
begin perform private.require_careers_service();return query select a.* from public.team_applications a where a.ready_at is not null and a.approved_at is null and a.processing_action is null
 and (not exists(select 1 from public.careers_alert_events e where e.application_id=a.id and e.channel='sms')
 or not exists(select 1 from public.careers_alert_events e where e.application_id=a.id and e.channel='email')
 or exists(select 1 from public.careers_alert_events e where e.application_id=a.id and e.state='failed')) order by a.created_at limit 50;end $$;
revoke all on function public.careers_alert_candidates() from public,anon,authenticated;
grant execute on function public.careers_alert_candidates() to service_role;
commit;
