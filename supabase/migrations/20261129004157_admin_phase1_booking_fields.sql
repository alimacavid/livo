begin;
alter table public.bookings
  add column crew_lead_id uuid references public.staff(id),
  add column admin_notes text check (length(admin_notes) <= 10000),
  add column is_paid boolean,
  add column paid_at timestamptz,
  add column scheduled_start_at timestamptz;
-- NULL payment state means not yet reconciled; never backfill historical payments.
commit;
