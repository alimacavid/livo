begin;
create table public.admin_customer_details (
  phone text primary key check (phone ~ '^\+[1-9][0-9]{7,14}$'),
  notes text not null default '' check (length(notes) <= 10000),
  tags text[] not null default '{}' check (tags <@ array['Residential','Commercial','Property Manager','Realtor','STR Manager']::text[]),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);
alter table public.admin_customer_details enable row level security;
grant select, insert, update, delete on public.admin_customer_details to authenticated;
create policy admin_customer_details_all on public.admin_customer_details for all to authenticated
  using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
  with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
