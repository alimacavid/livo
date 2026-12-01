-- REVIEW ONLY: do not apply until the owner has backed up the live project.
begin;
create table public.staff (
  id uuid primary key default gen_random_uuid(),
  name text not null check (length(trim(name)) > 0),
  phone text not null check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  role text not null check (role in ('manager','supervisor','crew')),
  active boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.staff enable row level security;
grant select, insert, update, delete on public.staff to authenticated;
create policy admin_staff_all on public.staff for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
