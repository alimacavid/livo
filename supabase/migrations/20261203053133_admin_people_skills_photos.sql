-- REVIEW ONLY. New admin model; do not apply or deploy in this step.
begin;
create table public.admin_services (
 id text primary key, name text not null, division text not null,
 division_name text not null, slug text not null, unique(division, slug)
);
-- Snapshot of published services.ts service identities, without prices.
insert into public.admin_services(id,name,division,division_name,slug) values
 ('house-cleaning/regular-cleaning', 'Standard House Cleaning', 'house-cleaning', 'House Cleaning', 'regular-cleaning'),
 ('move-cleaning/move-in-move-out-cleaning', 'Move-In / Move-Out Cleaning', 'move-cleaning', 'Move-In / Move-Out Cleaning', 'move-in-move-out-cleaning'),
 ('airbnb-cleaning/turnover-cleaning', 'Airbnb Turnover Cleaning', 'airbnb-cleaning', 'Airbnb Turnover Cleaning', 'turnover-cleaning'),
 ('detail-cleaning/appliance-detail-cleaning', 'Appliance & Detail Cleaning', 'detail-cleaning', 'Appliance & Detail Cleaning', 'appliance-detail-cleaning'),
 ('construction-cleaning/post-construction-cleaning', 'Home Renovations & New Builds', 'construction-cleaning', 'Post-Construction Cleaning', 'post-construction-cleaning'),
 ('construction-cleaning/commercial-construction-cleaning', 'Commercial Construction & Fit-Outs', 'construction-cleaning', 'Post-Construction Cleaning', 'commercial-construction-cleaning'),
 ('junk-removal/single-item-pickup', 'One Item Pickup', 'junk-removal', 'Junk Removal', 'single-item-pickup'),
 ('junk-removal/junk-removal-by-load', 'Home & Garage Clearouts', 'junk-removal', 'Junk Removal', 'junk-removal-by-load'),
 ('junk-removal/renovation-debris', 'Renovation Waste', 'junk-removal', 'Junk Removal', 'renovation-debris'),
 ('junk-removal/hot-tub-removal', 'Hot Tub Removal', 'junk-removal', 'Junk Removal', 'hot-tub-removal'),
 ('junk-removal/office-clearouts', 'Office & Building Clearouts', 'junk-removal', 'Junk Removal', 'office-clearouts'),
 ('commercial-cleaning/office-cleaning', 'Office Cleaning', 'commercial-cleaning', 'Office & Strata Cleaning', 'office-cleaning'),
 ('commercial-cleaning/strata-cleaning', 'Strata Common-Area Cleaning', 'commercial-cleaning', 'Office & Strata Cleaning', 'strata-cleaning'),
 ('restaurant-kitchen-cleaning/kitchen-cleaning', 'Restaurant & Kitchen Cleaning', 'restaurant-kitchen-cleaning', 'Restaurant & Kitchen Cleaning', 'kitchen-cleaning');
create table public.people (
 id uuid primary key references public.staff(id),
 name text not null check(length(trim(name)) between 1 and 120),
 phone text not null check(phone ~ '^\+[1-9][0-9]{7,14}$'),
 role text not null check(role in ('Lead','Crew')),
 active boolean not null default true,
 photo_path text check(photo_path is null or photo_path like id::text || '/%'),
 created_at timestamptz not null default now(), updated_at timestamptz not null default now()
);
insert into public.people(id,name,phone,role,active,created_at,updated_at)
 select id,name,phone,case when role in ('manager','supervisor') then 'Lead' else 'Crew' end,
 active,created_at,updated_at from public.staff;
create table public.person_skills (
 person_id uuid not null references public.people(id),
 service_id text not null references public.admin_services(id), primary key(person_id,service_id)
);
-- Existing staff identities/crew_lead_id remain intact. Skills are intentionally
-- unverified, not guessed; admin ticks verified skills before assigning teams.
alter table public.people enable row level security;
alter table public.person_skills enable row level security;
alter table public.admin_services enable row level security;
revoke all on public.people,public.person_skills,public.admin_services from anon,authenticated;
grant select,insert,update on public.people to authenticated;
grant select,insert,delete on public.person_skills to authenticated;
grant select on public.admin_services to authenticated;
grant all on public.people,public.person_skills,public.admin_services to service_role;
create policy admin_people on public.people for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_person_skills on public.person_skills for all to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin')
 with check((select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_service_catalog on public.admin_services for select to authenticated
 using((select auth.jwt()->'app_metadata'->>'role')='admin');
create function public.admin_save_person(p_id uuid,p_name text,p_phone text,p_role text,p_active boolean,p_skills text[],p_photo_path text default null)
returns void language plpgsql security invoker set search_path='' as $$
begin
 if (select auth.jwt()->'app_metadata'->>'role') is distinct from 'admin' then
  raise exception using errcode='42501',message='Admin session required'; end if;
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 insert into public.staff(id,name,phone,role,active) values(p_id,trim(p_name),p_phone,case when p_role='Lead' then 'supervisor' else 'crew' end,p_active)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,
 role=excluded.role,active=excluded.active,updated_at=now();
 insert into public.people(id,name,phone,role,active,photo_path) values(p_id,trim(p_name),p_phone,p_role,p_active,p_photo_path)
 on conflict(id) do update set name=excluded.name,phone=excluded.phone,role=excluded.role,
 active=excluded.active,photo_path=excluded.photo_path,updated_at=now();
 delete from public.person_skills where person_id=p_id;
 insert into public.person_skills(person_id,service_id) select p_id,s from (select distinct unnest(coalesce(p_skills,'{}'::text[])) s) skills;
end $$;
revoke all on function public.admin_save_person(uuid,text,text,text,boolean,text[],text) from public;
grant execute on function public.admin_save_person(uuid,text,text,text,boolean,text[],text) to authenticated;
-- Mirror profile edits to legacy staff so existing booking/crew texting stays valid.
create function private.mirror_person_staff() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 update public.staff set name=new.name,phone=new.phone,
 role=case when new.role='Lead' then 'supervisor' else 'crew' end,
 active=new.active,updated_at=now() where id=new.id;
 return new;
end $$;
revoke all on function private.mirror_person_staff() from public;
create trigger mirror_person_staff after update on public.people
 for each row execute function private.mirror_person_staff();
insert into storage.buckets(id,name,public,file_size_limit,allowed_mime_types)
 values('admin-people-photos','admin-people-photos',false,5242880,array['image/jpeg','image/png','image/webp']);
create policy admin_people_photo_read on storage.objects for select to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin');
create policy admin_people_photo_insert on storage.objects for insert to authenticated
 with check(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin'
 and exists(select 1 from public.people p where p.id::text=(storage.foldername(storage.objects.name))[1]));
create policy admin_people_photo_update on storage.objects for update to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin')
 with check(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin'
 and exists(select 1 from public.people p where p.id::text=(storage.foldername(storage.objects.name))[1]));
create policy admin_people_photo_delete on storage.objects for delete to authenticated
 using(bucket_id='admin-people-photos' and (select auth.jwt()->'app_metadata'->>'role')='admin');
commit;
