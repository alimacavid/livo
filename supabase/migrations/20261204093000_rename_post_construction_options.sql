-- REVIEW ONLY. Claude reviews/applies. Names only; IDs and relationships stay unchanged.
begin;
update public.admin_services
set name = 'Post-Construction Cleaning – Residential'
where id = 'construction-cleaning/post-construction-cleaning';
update public.admin_services
set name = 'Post-Construction Cleaning – Commercial'
where id = 'construction-cleaning/commercial-construction-cleaning';
commit;
