-- REVIEW ONLY. Claude supplies Vault secrets before enabling the reviewed functions.
begin;
create extension if not exists pg_cron with schema pg_catalog;
create extension if not exists pg_net with schema extensions;
create extension if not exists supabase_vault with schema vault;
create function private.enqueue_careers_maintenance() returns void
language plpgsql security definer set search_path='' as $$
declare endpoint text; token text;
begin
 select decrypted_secret into endpoint from vault.decrypted_secrets where name='careers_maintenance_url' limit 1;
 select decrypted_secret into token from vault.decrypted_secrets where name='careers_maintenance_token' limit 1;
 if endpoint is null or token is null then raise notice 'Careers maintenance Vault configuration is pending';return;end if;
 if endpoint !~ '^https://[a-z0-9]+[.]supabase[.]co/functions/v1/careers-maintenance$' then raise exception 'Invalid maintenance endpoint';end if;
 perform net.http_post(url:=endpoint,headers:=jsonb_build_object('Content-Type','application/json','Authorization','Bearer '||token),body:='{}'::jsonb,timeout_milliseconds:=120000);
end $$;
revoke all on function private.enqueue_careers_maintenance() from public,anon,authenticated;
-- Hourly cleanup: not-hired applications at 12 months, interrupted uploads,
-- pending deletions, old staff photos, rate-limit hashes, known-failed admin alerts.
select cron.schedule('livo-careers-maintenance','15 * * * *','select private.enqueue_careers_maintenance();');
commit;
