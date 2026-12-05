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
