-- REVIEW ONLY: Claude applies separately. Keeps all existing booking records.
begin;
alter table public.bookings add column archived_at timestamptz;
comment on column public.bookings.archived_at is 'Admin archive timestamp. NULL means active; archive preserves history and sends no notifications.';

-- Archive-only updates must not recalculate historical team/session fields.
drop trigger enforce_team_assignment on public.bookings;
create trigger enforce_team_assignment
  before insert or update of team_id, session, visit_time, scheduled_start_at,
    visit_date, admin_service_id, session_length, division, sub_service, items,
    kind, status, crew_lead_id
  on public.bookings for each row execute function private.enforce_team_assignment();

create function private.enforce_booking_archive() returns trigger
language plpgsql set search_path = '' as $$
begin
  if TG_OP = 'UPDATE' then
    if new.archived_at is not distinct from old.archived_at then return new; end if;
  elsif new.archived_at is null then
    return new;
  end if;
  if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
    raise exception using errcode = '42501', message = 'Admin session required to archive or restore bookings.';
  end if;
  if new.archived_at is not null then
    if new.status is distinct from 'cancelled'
       and (new.visit_date is null or new.visit_date >= (now() at time zone 'America/Vancouver')::date) then
      raise exception 'Only past or cancelled bookings can be archived.';
    end if;
    new.archived_at := now();
  end if;
  return new;
end $$;
revoke all on function private.enforce_booking_archive() from public, anon, authenticated;
create trigger enforce_booking_archive before insert or update of archived_at
  on public.bookings for each row execute function private.enforce_booking_archive();
-- Existing admin-only UPDATE RLS stays in place. No new public permissions.
commit;
