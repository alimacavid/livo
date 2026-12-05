-- REVIEW ONLY. Claude reviews/applies after 20261204083500. Do not apply in this task.
begin;
create or replace function public.admin_set_service_session_blocks(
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
 if exists(select 1 from unnest(p_dates) d where d < (now() at time zone 'America/Vancouver')::date) then
  raise exception 'Past dates cannot be locked or unlocked (Vancouver time)'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,service_id,session,blocked,internal_note)
 select d,'service:'||p_service,null,p_service,s,p_blocked,coalesce(p_note,'')
 from (select distinct unnest(p_dates) d) dates cross join (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,
  internal_note=coalesce(p_note,public.session_blocks.internal_note);
 -- Only session_blocks changes. Already-booked jobs remain booked.
end $$;
create or replace function public.admin_set_session_blocks(p_date date,p_team uuid,p_sessions text[],p_blocked boolean,p_note text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then raise exception using errcode='42501',message='Admin session required'; end if;
 if p_sessions is null or cardinality(p_sessions) not between 1 and 3
  or not p_sessions <@ array['Morning','Midday','Afternoon'] then raise exception 'Choose one to three current sessions'; end if;
 if p_date is null or p_date < (now() at time zone 'America/Vancouver')::date then
  raise exception 'Past dates cannot be locked or unlocked (Vancouver time)'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.session_blocks(date,scope,team_id,session,blocked,internal_note)
 select p_date,coalesce(p_team::text,'all'),p_team,s,p_blocked,coalesce(p_note,'') from (select distinct unnest(p_sessions) s) sessions
 on conflict(date,scope,session) do update set blocked=excluded.blocked,internal_note=coalesce(p_note,public.session_blocks.internal_note);
end $$;
-- CREATE OR REPLACE preserves the existing admin-only function grants and RLS.
commit;
