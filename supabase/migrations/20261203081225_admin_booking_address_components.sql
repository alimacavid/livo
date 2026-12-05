-- REVIEW ONLY. Do not apply in this task.
begin;
alter table public.bookings add column city text check(city is null or length(city)<=120);
alter table public.bookings add column postal_code text check(postal_code is null or length(postal_code)<=20);
-- Existing admin INSERT/UPDATE/SELECT grants and RLS cover these optional fields.
-- Public bookings remain compatible: neither column is required or defaulted.
commit;
