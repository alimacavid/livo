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
