-- REVIEW ONLY. Claude reviews/applies. No existing booking rows are changed.
begin;

create function public.public_session_availability(p_service text, p_from date, p_to date)
returns table(date date, session text, available boolean)
language plpgsql stable security definer set search_path='' as $$
begin
 if p_from is null or p_to is null or p_to < p_from or p_to - p_from > 61 then
  raise exception 'Choose a date range of one to 62 days';
 end if;
 if p_service is null or not exists(select 1 from public.admin_services s where s.id=p_service) then
  raise exception 'Choose a valid service';
 end if;
 return query
 select p_from + d.offset_days, s.name,
  p_from + d.offset_days >= (now() at time zone 'America/Vancouver')::date
  and not exists (
   select 1 from public.session_blocks b
   where b.date=p_from + d.offset_days and b.session=s.name and b.blocked
    and (b.scope='all' or b.service_id=p_service)
  )
 from pg_catalog.generate_series(0,p_to-p_from) as d(offset_days)
 cross join (values ('Morning'::text),('Midday'::text),('Afternoon'::text)) as s(name)
 order by 1,case s.name when 'Morning' then 1 when 'Midday' then 2 else 3 end;
end $$;
revoke all on function public.public_session_availability(text,date,date) from public;
grant execute on function public.public_session_availability(text,date,date) to anon,authenticated,service_role;

create function private.enforce_public_session_locks() returns trigger
language plpgsql security definer set search_path='' as $$
declare chosen_session text; chosen_service text;
begin
 if (select auth.jwt()->'app_metadata'->>'role')='admin' then return new; end if;
 -- Use the submitted window, not a caller-supplied session that could bypass a lock.
 chosen_session:=private.window_session(new.visit_time);
 -- Canonical division/sub-service takes precedence over a conflicting supplied ID.
 select s.id into chosen_service from public.admin_services s
  where s.division=new.division and s.slug=new.sub_service;
 chosen_service:=coalesce(chosen_service,private.job_service(new));
 -- Serialize inserts against the existing admin lock/unlock functions.
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 if new.visit_date < (now() at time zone 'America/Vancouver')::date
  or (new.admin_service_id is not null and new.admin_service_id is distinct from chosen_service)
  or (new.session is not null and new.session is distinct from chosen_session)
  or (new.kind='booking' and (new.visit_date is null or chosen_session is null))
  or exists(select 1 from public.session_blocks b where b.date=new.visit_date
   and b.session=chosen_session and b.blocked
   and (b.scope='all' or b.service_id=chosen_service)) then
  raise exception using errcode='P0001',message='That time is no longer available. Please choose another.';
 end if;
 return new;
end $$;
revoke all on function private.enforce_public_session_locks() from public,anon,authenticated;
-- INSERT only: existing bookings and all admin inserts retain their current behaviour.
create trigger enforce_public_session_locks before insert on public.bookings
 for each row execute function private.enforce_public_session_locks();
commit;
