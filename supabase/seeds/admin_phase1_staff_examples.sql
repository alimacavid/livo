-- OPTIONAL. Edit these fictional examples before running. Never run automatically.
-- Run only after the owner has backed up and applied all Phase 1 migrations.
begin;
insert into public.staff (name, phone, role, active) values
  ('Example Manager - replace me', '+16045550111', 'manager', true),
  ('Example Supervisor - replace me', '+16045550112', 'supervisor', true),
  ('Example Crew Lead - replace me', '+16045550113', 'crew', true);
commit;
