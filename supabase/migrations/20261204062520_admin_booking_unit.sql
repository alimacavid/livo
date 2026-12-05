-- REVIEW ONLY. Claude reviews/applies; do not apply in this task.
begin;
alter table public.bookings add column unit text check(unit is null or char_length(unit)<=20);
-- Optional column; existing admin grants/RLS and public inserts remain compatible.
commit;
