-- REVIEW ONLY. Apply after people/skills, never in this task.
begin;
create table public.teams (
 id uuid primary key default gen_random_uuid(),
 name text not null check(length(trim(name)) between 1 and 80),
 vehicle text not null default '' check(length(vehicle)<=120),
 max_jobs_per_session integer not null default 1 check(max_jobs_per_session between 1 and 10)
);
create table public.daily_teams (
 date date not null,team_id uuid not null references public.teams(id),
 name text not null check(length(trim(name)) between 1 and 80),
 vehicle text not null default '' check(length(vehicle)<=120),
 lead_id uuid references public.people(id),primary key(date,team_id)
);
create table public.daily_team_members (
 date date not null,person_id uuid not null references public.people(id),team_id uuid not null,
 primary key(date,person_id), unique(date,person_id,team_id),
 foreign key(date,team_id) references public.daily_teams(date,team_id) on delete cascade
);
alter table public.daily_teams add constraint daily_team_lead_is_member
 foreign key(date,lead_id,team_id) references public.daily_team_members(date,person_id,team_id)
 deferrable initially deferred;
alter table public.teams enable row level security;
alter table public.daily_teams enable row level security;
alter table public.daily_team_members enable row level security;
revoke all on public.teams,public.daily_teams,public.daily_team_members from anon,authenticated;
grant select,insert,update,delete on public.teams,public.daily_teams,public.daily_team_members to authenticated;
grant all on public.teams,public.daily_teams,public.daily_team_members to service_role;
create policy admin_teams on public.teams for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_daily_teams on public.daily_teams for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_daily_members on public.daily_team_members for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin') with check((select auth.jwt()->'app_metadata'->>'role')='admin');
-- Serialize roster, skills and assignment changes with the existing booking lock.
create trigger lock_people before insert or update or delete on public.people for each statement execute function private.lock_schedule();
create trigger lock_person_skills before insert or update or delete on public.person_skills for each statement execute function private.lock_schedule();
create trigger lock_teams before insert or update or delete on public.teams for each statement execute function private.lock_schedule();
create trigger lock_daily_teams before insert or update or delete on public.daily_teams for each statement execute function private.lock_schedule();
create trigger lock_daily_members before insert or update or delete on public.daily_team_members for each statement execute function private.lock_schedule();
create function public.admin_save_daily_team(p_date date,p_team uuid,p_name text,p_vehicle text,p_capacity integer default 1)
returns uuid language plpgsql security invoker set search_path='' as $$
declare team uuid:=coalesce(p_team,gen_random_uuid());
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.teams(id,name,vehicle,max_jobs_per_session) values(team,p_name,p_vehicle,p_capacity)
 on conflict(id) do update set name=excluded.name,vehicle=excluded.vehicle,max_jobs_per_session=excluded.max_jobs_per_session;
 insert into public.daily_teams(date,team_id,name,vehicle) values(p_date,team,p_name,p_vehicle)
 on conflict(date,team_id) do update set name=excluded.name,vehicle=excluded.vehicle;
 return team;
end $$;
create function public.admin_move_person(p_date date,p_person uuid,p_team uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_team is not null and not exists(select 1 from public.people where id=p_person and active) then
  raise exception 'Only active people can join a team'; end if;
 update public.daily_teams set lead_id=null where date=p_date and lead_id=p_person and (p_team is null or team_id<>p_team);
 if p_team is null then delete from public.daily_team_members where date=p_date and person_id=p_person;
 else
  insert into public.daily_team_members(date,person_id,team_id) values(p_date,p_person,p_team)
  on conflict(date,person_id) do update set team_id=excluded.team_id;
  update public.daily_teams set lead_id=p_person where date=p_date and team_id=p_team and lead_id is null
   and exists(select 1 from public.people where id=p_person and role='Lead' and active);
 end if;
end $$;
create function public.admin_set_team_lead(p_date date,p_team uuid,p_lead uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if p_lead is not null and not exists(select 1 from public.people p join public.daily_team_members m on m.person_id=p.id
  where m.date=p_date and m.team_id=p_team and p.id=p_lead and p.active and p.role='Lead') then
  raise exception 'Choose an active Lead who is in this team'; end if;
 update public.daily_teams set lead_id=p_lead where date=p_date and team_id=p_team;
end $$;
create function public.admin_copy_yesterday(p_date date)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if exists(select 1 from public.daily_teams where date=p_date) then raise exception 'Copy teams onto an empty day; existing teams will not be replaced'; end if;
 if not exists(select 1 from public.daily_teams where date=p_date-1) then raise exception 'Yesterday has no teams to copy'; end if;
 insert into public.daily_teams(date,team_id,name,vehicle)
 select p_date,team_id,name,vehicle from public.daily_teams where date=p_date-1;
 insert into public.daily_team_members(date,person_id,team_id)
 select p_date,m.person_id,m.team_id from public.daily_team_members m join public.people p on p.id=m.person_id
 where m.date=p_date-1 and p.active;
 update public.daily_teams d set lead_id=y.lead_id from public.daily_teams y,public.people p
 where d.date=p_date and y.date=p_date-1 and d.team_id=y.team_id and p.id=y.lead_id and p.active and p.role='Lead'
 and exists(select 1 from public.daily_team_members m where m.date=p_date and m.team_id=d.team_id and m.person_id=p.id);
end $$;
revoke all on function public.admin_save_daily_team(date,uuid,text,text,integer),public.admin_move_person(date,uuid,uuid),
 public.admin_set_team_lead(date,uuid,uuid),public.admin_copy_yesterday(date) from public;
grant execute on function public.admin_save_daily_team(date,uuid,text,text,integer),public.admin_move_person(date,uuid,uuid),
 public.admin_set_team_lead(date,uuid,uuid),public.admin_copy_yesterday(date) to authenticated;
commit;
