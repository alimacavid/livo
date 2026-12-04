-- REVIEW ONLY for Claude. Do not apply in this task.
-- Worker availability is independent of booking/session capacity and locks.
begin;
-- Run deferred training guards immediately; do not disable them during the data conversion.
set constraints all immediate;
alter table public.people drop constraint team_availability_shape;
-- Preserve the days and the original shift order; collapse duplicates after Midday -> Afternoon.
update public.people p
set availability=jsonb_set(p.availability,'{sessions}',(
 select coalesce(jsonb_agg(mapped.shift order by mapped.first_position),'[]'::jsonb)
 from (
  select case value when 'Midday' then 'Afternoon' else value end as shift,min(position) as first_position
  from jsonb_array_elements_text(p.availability->'sessions') with ordinality as old_shift(value,position)
  group by case value when 'Midday' then 'Afternoon' else value end
 ) mapped
)),updated_at=now()
where p.availability->'sessions' ? 'Midday';
alter table public.people add constraint team_availability_shape check(
 jsonb_typeof(availability)='object' and availability ?& array['days','sessions']
 and availability-'days'-'sessions'='{}'::jsonb
 and jsonb_typeof(availability->'days')='array' and jsonb_typeof(availability->'sessions')='array'
 and availability <@ '{"days":["Mon","Tue","Wed","Thu","Fri","Sat","Sun"],"sessions":["Morning","Afternoon","Evening","Overnight"]}'::jsonb
 and jsonb_array_length(availability->'days')<=7 and jsonb_array_length(availability->'sessions')<=4);
commit;
