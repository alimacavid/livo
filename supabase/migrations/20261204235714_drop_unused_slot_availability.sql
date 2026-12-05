-- Retire the unused legacy public RPC. Deliberately no CASCADE.
drop function if exists public.slot_availability(date, date);
