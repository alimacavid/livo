-- REVIEW ONLY. Do not run until Phase 2 and both crew Edge Functions are deployed.
-- Create a dedicated Supabase Auth user with app_metadata.role = admin.
-- Set CREW_SCHEDULER_USER_ID in Edge secrets to that user's UUID.
-- Store crew_scheduler_email, crew_scheduler_password, project_url and
-- publishable_key using the Vault UI. Never commit actual credentials.
-- The password grant obtains a fresh verified admin JWT each night; no expiring
-- user access token is hard-coded in cron. Disable the scheduler user to revoke.
create extension if not exists pg_cron;
create extension if not exists pg_net with schema extensions;
create extension if not exists http with schema extensions;
create or replace function private.invoke_crew_nightly() returns void
language plpgsql security definer set search_path = '' as $$
declare base text; api_key text; email text; password text;
 token_response record; jwt text;
begin
 if extract(hour from now() at time zone 'America/Vancouver') <> 19 then return; end if;
 select decrypted_secret into base from vault.decrypted_secrets where name = 'project_url';
 select decrypted_secret into api_key from vault.decrypted_secrets where name = 'publishable_key';
 select decrypted_secret into email from vault.decrypted_secrets where name = 'crew_scheduler_email';
 select decrypted_secret into password from vault.decrypted_secrets where name = 'crew_scheduler_password';
 if base is null or api_key is null or email is null or password is null then
  raise exception 'Crew scheduler Vault configuration is incomplete';
 end if;
 select * into token_response from extensions.http((
  'POST', base || '/auth/v1/token?grant_type=password',
  array[extensions.http_header('apikey', api_key)], 'application/json',
  jsonb_build_object('email', email, 'password', password)::text
 )::extensions.http_request);
 if token_response.status <> 200 then raise exception 'Crew scheduler authentication failed'; end if;
 jwt := token_response.content::jsonb->>'access_token';
 if jwt is null then raise exception 'Crew scheduler JWT missing'; end if;
 perform net.http_post(
  url := base || '/functions/v1/crew-next-day',
  headers := jsonb_build_object('Content-Type', 'application/json', 'apikey', api_key, 'Authorization', 'Bearer ' || jwt),
  body := '{}'::jsonb, timeout_milliseconds := 120000
 );
end $$;
revoke all on function private.invoke_crew_nightly() from public, anon, authenticated;
-- Hourly UTC, with named-zone checks in SQL AND the sender, follows Vancouver
-- timezone rules without assuming a fixed UTC offset. Deduplication is per day/lead.
select cron.schedule('livo-crew-next-day-7pm', '0 * * * *',
 'select private.invoke_crew_nightly()');
-- Monitor cron.job_run_details and net._http_response; ambiguous SMS results
-- remain claimed in crew_sms_log and need provider review before a manual resend.
