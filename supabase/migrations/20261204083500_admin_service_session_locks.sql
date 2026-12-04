-- REVIEW ONLY. Claude reviews/applies. Do not apply in this task.
begin;
alter table public.session_blocks add column service_id text references public.admin_services(id);
alter table public.session_blocks drop constraint session_blocks_check;
alter table public.session_blocks add constraint session_blocks_scope_check check(
 (service_id is null and ((team_id is null and scope='all') or (team_id is not null and scope=team_id::text)))
 or (service_id is not null and team_id is null and scope='service:'||service_id)
);
-- Existing primary key, admin-only RLS, schedule lock trigger and table grants remain.
create function public.admin_set_service_session_blocks(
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
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,service_id,session,blocked,internal_note)
 select d,'service:'||p_service,null,p_service,s,p_blocked,coalesce(p_note,'')
 from (select distinct unnest(p_dates) d) dates cross join (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,
  internal_note=coalesce(p_note,public.session_blocks.internal_note);
 -- Only session_blocks changes. Already-booked jobs remain booked.
end $$;
revoke all on function public.admin_set_service_session_blocks(date[],text[],text,boolean,text) from public,anon;
grant execute on function public.admin_set_service_session_blocks(date[],text[],text,boolean,text) to authenticated;

-- Preserve public Evening compatibility and existing validation. Scope locks to the job service.
create or replace function private.enforce_team_assignment() returns trigger
language plpgsql security definer set search_path='' as $$
declare lead uuid; svc text; length integer; span text[]; changed boolean:=true;
begin
 -- Public booking compatibility until Step B. Do not run admin assignment
 -- validation or reject the historical public Evening arrival window.
 if TG_OP='INSERT' and (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin'
  and new.visit_time='Evening' then
  new.session:=null;
  return new;
 end if;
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
  and (b.service_id is null or b.service_id=svc)
  and (b.team_id is null or b.team_id=new.team_id)) then raise exception 'One of the required team sessions is blocked'; end if;
 if exists(select 1 from public.bookings b where b.id<>new.id and b.kind='booking' and b.status<>'cancelled'
  and b.visit_date=new.visit_date and b.team_id=new.team_id and private.job_span(b.session,b.session_length) && span) then
  raise exception 'This team already has work in one of the required sessions'; end if;
 return new;
end $$;
commit;
