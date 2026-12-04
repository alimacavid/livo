-- REVIEW ONLY: do not apply until the matching Edge Functions are reviewed.
begin;
-- One global team count; dated window rules override it without being reset.
create table public.slot_settings (
  id boolean primary key default true check (id),
  teams_available integer not null default 1 check (teams_available between 0 and 100)
);
insert into public.slot_settings (id) values (true);
create table public.slot_windows (time_window text primary key);
insert into public.slot_windows (time_window) values
 ('Morning'), ('Midday'), ('Afternoon'), ('Early Turnover'),
 ('Standard Turnover'), ('Late Turnover'), ('Agree a visit time');
create table public.slot_rules (
  date date not null,
  time_window text not null references public.slot_windows(time_window),
  capacity integer check (capacity between 0 and 100),
  blocked boolean not null default false,
  internal_note text not null default '' check (length(internal_note) <= 10000),
  primary key (date, time_window)
);
alter table public.slot_settings enable row level security;
alter table public.slot_windows enable row level security;
alter table public.slot_rules enable row level security;
revoke all on public.slot_settings, public.slot_windows, public.slot_rules from anon, authenticated;
grant select on public.slot_windows to authenticated;
grant select, update on public.slot_settings to authenticated;
grant select, insert, update, delete on public.slot_rules to authenticated;
grant all on public.slot_settings, public.slot_windows, public.slot_rules to service_role;
create policy admin_slot_windows on public.slot_windows for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_settings on public.slot_settings for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_rules on public.slot_rules for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
alter table public.bookings add column crew_notified_at timestamptz;
create index bookings_slot_capacity_idx on public.bookings(visit_date, visit_time)
 where kind = 'booking' and status <> 'cancelled';

create schema if not exists private;
revoke all on schema private from public;
-- Serialize capacity-affecting writes, including admin reschedules and rules.
-- One short transaction lock avoids lock-order deadlocks across whole-day edits.
create function private.lock_schedule() returns trigger
language plpgsql set search_path = '' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 return null;
end $$;
create trigger lock_booking_schedule before insert or update or delete on public.bookings
 for each statement execute function private.lock_schedule();
create trigger lock_slot_rules before insert or update or delete on public.slot_rules
 for each statement execute function private.lock_schedule();
create trigger lock_slot_settings before insert or update or delete on public.slot_settings
 for each statement execute function private.lock_schedule();

-- Definer is needed to count all jobs regardless of the caller's RLS visibility.
-- Trigger only; never callable as a public API.
create function private.enforce_slot_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer; is_blocked boolean;
begin
 if new.kind <> 'booking' or new.status = 'cancelled' then return new; end if;
 if TG_OP = 'UPDATE' then
  if old.kind = 'booking' and old.status <> 'cancelled'
   and old.visit_date = new.visit_date and old.visit_time = new.visit_time then
   return new;
  end if;
 end if;
 select coalesce(r.capacity, s.teams_available), coalesce(r.blocked, false)
 into cap, is_blocked from public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.time_window = w.time_window and r.date = new.visit_date
 where s.id = true and w.time_window = new.visit_time;
 if cap is null or is_blocked or (select count(*) from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date = new.visit_date and b.visit_time = new.visit_time and b.id <> new.id) >= cap then
  raise exception using errcode = 'P0001', message = 'slot_unavailable';
 end if;
 return new;
end $$;
revoke all on function private.lock_schedule(), private.enforce_slot_capacity() from public;
create trigger enforce_slot_capacity before insert or update on public.bookings
 for each row execute function private.enforce_slot_capacity();

-- Deliberately privileged, read-only aggregate boundary: raw bookings/rules stay
-- private. No counts, capacity, notes, customer fields or reasons can be returned.
create function public.slot_availability(start_date date, end_date date)
returns table(date date, "window" text, available boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
 if start_date is null or end_date is null or end_date < start_date
  or end_date - start_date > 61 then
  raise exception 'Choose a range of at most 62 days';
 end if;
 return query
 select d.day::date, w.time_window,
  not coalesce(r.blocked, false) and coalesce(n.booked, 0) < coalesce(r.capacity, s.teams_available)
 from pg_catalog.generate_series(start_date::timestamp, end_date::timestamp, interval '1 day') d(day)
 cross join public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.date = d.day::date and r.time_window = w.time_window
 left join (
  select b.visit_date, b.visit_time, count(*) booked from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date between start_date and end_date group by b.visit_date, b.visit_time
 ) n on n.visit_date = d.day::date and n.visit_time = w.time_window
 where s.id = true;
end $$;
revoke all on function public.slot_availability(date,date) from public;
grant execute on function public.slot_availability(date,date) to anon, authenticated, service_role;

-- One-tap admin block; invoker RLS applies. Existing capacity/notes are untouched.
create function public.block_schedule_windows(p_date date, p_windows text[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
 if coalesce((select auth.jwt()->'app_metadata'->>'role'), '') <> 'admin' then
  raise exception using errcode = '42501', message = 'Admin session required';
 end if;
 if p_date is null or p_windows is null or cardinality(p_windows) not between 1 and 7 then
  raise exception 'Choose a date and valid windows';
 end if;
 insert into public.slot_rules (date, time_window, blocked)
 select p_date, w, true from (select distinct unnest(p_windows) as w) windows
 on conflict (date, time_window) do update set blocked = true;
end $$;
revoke all on function public.block_schedule_windows(date,text[]) from public;
grant execute on function public.block_schedule_windows(date,text[]) to authenticated;

-- Claims prevent concurrent/retried sends from duplicating an accepted message.
-- An uncertain provider result stays claimed for manual review rather than retrying.
create table public.crew_sms_log (
 id uuid primary key default gen_random_uuid(),
 dedupe_key text not null unique,
 booking_id uuid references public.bookings(id) on delete set null,
 staff_id uuid not null references public.staff(id),
 state text not null default 'sending' check (state in ('sending','sent','failed','unknown')),
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_sid text
);
alter table public.crew_sms_log enable row level security;
revoke all on public.crew_sms_log from anon, authenticated;
grant select on public.crew_sms_log to authenticated;
grant all on public.crew_sms_log to service_role;
create policy admin_crew_sms_read on public.crew_sms_log for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
