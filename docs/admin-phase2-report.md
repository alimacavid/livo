# LIVO Admin Phase 2 review report

Branch: `admin-phase2`, based on fetched `origin/main` at `ed62893`.

Implemented slot availability, responsive Schedule, Team management, booking crew text preview/send, and nightly next-day crew digests. No migrations applied, functions deployed, schedule activated, or real texts/emails sent. Production merge is pending backend integration checks: the updated booking page fails closed when the undeployed availability RPC is absent.

## Teams available and one-tap blocking update

The Schedule page has one visible “Teams available” setting, initially **1**, that supplies the capacity for every named window and every date. Saving it updates one singleton `slot_settings` row; it does not rewrite `slot_rules`. A non-null capacity override for a specific date/window takes precedence, and Block always prevents booking regardless of capacity. Both the availability RPC and the booking trigger use this same precedence. Setting teams to 0 makes inherited windows unavailable; explicit overrides still take precedence.

Each day has **Block morning**, **Block afternoon**, and **Block whole day** buttons on desktop and phone. A single click/tap saves immediately without a confirmation dialog. Morning targets the exact `Morning` window, Afternoon targets `Afternoon`, and whole day targets all seven catalogue windows (including turnover windows and Agree a visit time). Other windows can still be blocked/unblocked from their cell panel. All actions preserve existing jobs, overrides and internal notes. The authenticated invoker RPC `block_schedule_windows` inserts missing rules and updates only `blocked` on existing rules, atomically under RLS and the existing schedule transaction lock.

The original Phase 2 migration is still unapplied and has been revised in place. `slot_windows` holds the read-only window catalogue; `slot_settings` now holds only the singleton team count. No live schema was changed and no additional migration was applied.

## Public files changed

Customer-facing source files changed (exactly):
- `src/pages/book.astro`: availability loading/retry; disabled full/blocked windows marked “Unavailable”; unavailable days disabled/grey; stale selections cleared; friendly race recovery back to the date picker; contrast fixes for date/time helper text and booking headings.
- `src/lib/api.ts`: boolean-only availability RPC client, fail-closed errors, and local-only availability fixtures using the same global team count and date/window overrides for test mode.

No files under `public/` changed. Shared site layout, service catalogue/prices, redirects, and public navigation are unchanged. Admin-only navigation/styles and modules are listed below.

## Admin files changed

- `src/components/admin/Navigation.astro`: Schedule and Team links; removed their Soon labels on desktop and phone.
- `src/lib/admin/app.ts`: Schedule/Team routing and crew controls on booking detail.
- `src/lib/admin/data.ts`: staff and slot CRUD, protected crew Edge Function calls, local fixture writes.
- `src/lib/admin/model.ts`: `crew_notified_at` field.
- `src/lib/admin/phase2.ts`: responsive week/day schedule, arrows/swipe/Today, slot panel, job links, capacity stepper, block/unblock, one-tap morning/afternoon/day blocking, internal notes, one global Teams available setting; Team editor; crew preview/send.
- `src/lib/admin/schedule-model.ts`: catalogue-derived window names, date arithmetic, capacity/status derivation.
- `src/pages/admin/schedule.astro`, `src/pages/admin/team.astro`: new routes in the existing LIVO shell.
- `src/styles/admin.css`: schedule colors, responsive cards/grid, side panels, crew preview, Team layout.

## Behavior and security

- Capacity is shared by each exact named window across services, initially 1 via Teams available. Date/window overrides may be null (inherit Teams available); capacity 0 is unavailable. Quotes do not consume capacity. Every non-cancelled `kind=booking` row counts, including completed jobs.
- Customer date selection disables a day when all windows for the selected service are unavailable. A whole-day admin block covers all seven catalogue windows. Existing jobs stay visible after blocking/lowering capacity; edits that do not add occupancy remain possible.
- Public RPC returns only `date`, `window`, `available`. It intentionally uses a narrowly scoped definer aggregate to read private rows; raw tables have admin-only RLS, explicit privileges, fixed empty search paths, and no public write API. The RPC accepts at most 62 days per call.
- Booking preflight rejects full/blocked/unknown windows; the database trigger checks again under a transaction advisory lock. It also protects admin inserts, reschedules and uncancels from capacity races. Rules/default writes use the same lock.
- Both crew senders validate the bearer JWT using `auth.getUser()` and require `app_metadata.role=admin`. Nightly bulk sends additionally require the dedicated `CREW_SCHEDULER_USER_ID`. Browser clients receive no provider or service-role secrets.
- Crew lead means the active staff member assigned via `crew_lead_id`; the existing staff roles remain manager/supervisor/crew. Unassigned, inactive, cancelled and quote jobs cannot receive an individual crew text. Nightly sends skip active staff with no assigned jobs.
- Preview is server-built. Fingerprints cover message, recipient phone and lead ID; stale previews are rejected. A stable request ID prevents duplicate retries. Timestamp is written only after Twilio accepts the message (acceptance is not a delivery receipt).
- Nightly digests list time window, service and area only. One claim per next-day/lead prevents duplicate nightly sends. Ambiguous provider responses remain claimed and need manual provider review; they are not retried automatically.
- Cron runs hourly at minute 0 and checks the named Vancouver timezone before invoking. It obtains a fresh admin JWT using a dedicated account and Vault credentials; the Edge Function independently checks the local hour is 19. No hard-coded UTC offset or expiring access token.

## Build and type checks

Passed: `npm run build` (30 generated pages including 404), browser TypeScript check, all three Edge Function type checks, and `git diff --check`. Built JavaScript contains no Twilio or service-role secret variable names.

## Browser and accessibility checks

Passed on the production bundle at 1280px and 390px: Schedule, slot panel, Team, staff editor, booking detail, crew preview, public date picker and time windows. All 16 scans report zero axe WCAG A/AA violations and no horizontal overflow. Tested default capacity 1, global team-count changes across every window, explicit override preservation, resetting an override to inherit, capacity stepping, note/block persistence, each one-tap morning/afternoon/whole-day block without a dialog, unblocking, week/day arrows, Today, staff add/edit/deactivate, and simulated preview/send timestamp. All 29 generated index routes return HTTP 200.

Separate mocked production-host booking test passes: missing RPC fails closed, Retry recovers, full windows cannot be selected, private extra fields never reach the UI, and a server-side full-slot race shows the exact friendly message and returns to date selection. All external requests were intercepted.

## Edge Function and regression checks

Passed 7 mocked Edge Function tests: customer privacy/access message, area-only digest, Vancouver timezone/year rollover, missing/non-admin JWT denial, preview fingerprint mismatch, successful send/retry deduplication and timestamp, provider failure without timestamp, booking preflight/race rejection, dedicated scheduler authorization, 7pm gate and nightly deduplication. (Several cases share a test.)

Passed 13 existing admin unit tests covering booking controls, historical pricing, calendar tabs and admin booking creation.

## SQL checks

Parsed all 41 migration SQL statements and its 4 PL/pgSQL functions; parsed all 6 schedule SQL statements and its PL/pgSQL function using PostgreSQL's parser via pglast. No SQL executed. Live RLS, concurrent database writes, extension installation, Auth/Vault login and actual provider delivery remain untested because the requested migration/functions/schedule are intentionally unapplied/undeployed.

## Deployment prerequisites (not performed)

1. Review and apply the migration in an isolated Supabase environment; verify anon/customer denial on raw tables, boolean-only RPC output, simultaneous last-slot requests, reschedule/uncancel checks and blocked-day behavior.
2. Deploy reviewed `send-booking-confirmation`, `admin-crew-text`, `crew-next-day` with their shared files. The public booking endpoint stays public. For the new crew endpoints, use `verify_jwt=false` at the gateway with the mandatory explicit `getUser()` admin JWT checks in this code (supports current signing keys); do not remove those checks.
3. Reuse existing `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` Edge secrets. Create a dedicated password-auth scheduler account with admin app metadata, set `CREW_SCHEDULER_USER_ID`, and store scheduler credentials plus project URL/publishable key in Vault as named in the schedule script. No credentials are included here.
4. Review/run the separate schedule script only after backend validation. It needs pg_cron, pg_net and http in the indicated schemas. Check cron history, net HTTP responses and `crew_sms_log` for failures.
5. Complete real authenticated backend integration checks before merging to production. The branch does not auto-apply SQL or deploy Edge Functions.

## Follow-up validation

Reran the production build, browser TypeScript check, all 16 accessibility/overflow scans at 1280px and 390px, all 29 index-route loads, the mocked production-host booking test and the 13 existing admin tests. The browser coverage now confirms that one booking fills a default-capacity window; changing Teams available changes every inherited capacity while preserving explicit overrides and blocks; clearing an override restores inheritance; all three day buttons are one-tap; and blocking preserves capacities and notes. The updated migration parses without executing SQL. No Edge Function source changed in this follow-up.

## Tests added

`tests/admin-phase2.browser.cjs`, `tests/admin-phase2.public.browser.cjs`, `tests/admin-phase2.edge.test.ts`, `tests/deno-phase2.json`, `tests/support/crew-db.ts`. Browser scripts accept `LIVO_PLAYWRIGHT_MODULE`, `LIVO_AXE_PATH`, `ADMIN_BASE` / `PUBLIC_BASE`. Edge tests run with `deno test --allow-env --config tests/deno-phase2.json tests/admin-phase2.edge.test.ts`; no network permission is granted.

## Complete SQL and Edge Function source

The following blocks are the complete file contents, without omissions.

### Migration SQL

`supabase/migrations/20261203043716_admin_phase2_slots_crew.sql`

```sql
-- REVIEW ONLY: do not apply until the matching Edge Functions are reviewed.
begin;
-- One global team count; dated window rules override it without being reset.
create table public.slot_settings (
  id boolean primary key default true check (id),
  teams_available integer not null default 1 check (teams_available between 0 and 100)
);
insert into public.slot_settings (id) values (true);
create table public.slot_windows (time_window text primary key);
insert into public.slot_windows (time_window) values
 ('Morning'), ('Midday'), ('Afternoon'), ('Early Turnover'),
 ('Standard Turnover'), ('Late Turnover'), ('Agree a visit time');
create table public.slot_rules (
  date date not null,
  time_window text not null references public.slot_windows(time_window),
  capacity integer check (capacity between 0 and 100),
  blocked boolean not null default false,
  internal_note text not null default '' check (length(internal_note) <= 10000),
  primary key (date, time_window)
);
alter table public.slot_settings enable row level security;
alter table public.slot_windows enable row level security;
alter table public.slot_rules enable row level security;
revoke all on public.slot_settings, public.slot_windows, public.slot_rules from anon, authenticated;
grant select on public.slot_windows to authenticated;
grant select, update on public.slot_settings to authenticated;
grant select, insert, update, delete on public.slot_rules to authenticated;
grant all on public.slot_settings, public.slot_windows, public.slot_rules to service_role;
create policy admin_slot_windows on public.slot_windows for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_settings on public.slot_settings for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
create policy admin_slot_rules on public.slot_rules for all to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin')
 with check ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
alter table public.bookings add column crew_notified_at timestamptz;
create index bookings_slot_capacity_idx on public.bookings(visit_date, visit_time)
 where kind = 'booking' and status <> 'cancelled';

create schema if not exists private;
revoke all on schema private from public;
-- Serialize capacity-affecting writes, including admin reschedules and rules.
-- One short transaction lock avoids lock-order deadlocks across whole-day edits.
create function private.lock_schedule() returns trigger
language plpgsql set search_path = '' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(7420162);
 return null;
end $$;
create trigger lock_booking_schedule before insert or update or delete on public.bookings
 for each statement execute function private.lock_schedule();
create trigger lock_slot_rules before insert or update or delete on public.slot_rules
 for each statement execute function private.lock_schedule();
create trigger lock_slot_settings before insert or update or delete on public.slot_settings
 for each statement execute function private.lock_schedule();

-- Definer is needed to count all jobs regardless of the caller's RLS visibility.
-- Trigger only; never callable as a public API.
create function private.enforce_slot_capacity() returns trigger
language plpgsql security definer set search_path = '' as $$
declare cap integer; is_blocked boolean;
begin
 if new.kind <> 'booking' or new.status = 'cancelled' then return new; end if;
 if TG_OP = 'UPDATE' then
  if old.kind = 'booking' and old.status <> 'cancelled'
   and old.visit_date = new.visit_date and old.visit_time = new.visit_time then
   return new;
  end if;
 end if;
 select coalesce(r.capacity, s.teams_available), coalesce(r.blocked, false)
 into cap, is_blocked from public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.time_window = w.time_window and r.date = new.visit_date
 where s.id = true and w.time_window = new.visit_time;
 if cap is null or is_blocked or (select count(*) from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date = new.visit_date and b.visit_time = new.visit_time and b.id <> new.id) >= cap then
  raise exception using errcode = 'P0001', message = 'slot_unavailable';
 end if;
 return new;
end $$;
revoke all on function private.lock_schedule(), private.enforce_slot_capacity() from public;
create trigger enforce_slot_capacity before insert or update on public.bookings
 for each row execute function private.enforce_slot_capacity();

-- Deliberately privileged, read-only aggregate boundary: raw bookings/rules stay
-- private. No counts, capacity, notes, customer fields or reasons can be returned.
create function public.slot_availability(start_date date, end_date date)
returns table(date date, "window" text, available boolean)
language plpgsql stable security definer set search_path = '' as $$
begin
 if start_date is null or end_date is null or end_date < start_date
  or end_date - start_date > 61 then
  raise exception 'Choose a range of at most 62 days';
 end if;
 return query
 select d.day::date, w.time_window,
  not coalesce(r.blocked, false) and coalesce(n.booked, 0) < coalesce(r.capacity, s.teams_available)
 from pg_catalog.generate_series(start_date::timestamp, end_date::timestamp, interval '1 day') d(day)
 cross join public.slot_windows w
 cross join public.slot_settings s
 left join public.slot_rules r on r.date = d.day::date and r.time_window = w.time_window
 left join (
  select b.visit_date, b.visit_time, count(*) booked from public.bookings b
  where b.kind = 'booking' and b.status <> 'cancelled'
   and b.visit_date between start_date and end_date group by b.visit_date, b.visit_time
 ) n on n.visit_date = d.day::date and n.visit_time = w.time_window
 where s.id = true;
end $$;
revoke all on function public.slot_availability(date,date) from public;
grant execute on function public.slot_availability(date,date) to anon, authenticated, service_role;

-- One-tap admin block; invoker RLS applies. Existing capacity/notes are untouched.
create function public.block_schedule_windows(p_date date, p_windows text[])
returns void language plpgsql security invoker set search_path = '' as $$
begin
 if coalesce((select auth.jwt()->'app_metadata'->>'role'), '') <> 'admin' then
  raise exception using errcode = '42501', message = 'Admin session required';
 end if;
 if p_date is null or p_windows is null or cardinality(p_windows) not between 1 and 7 then
  raise exception 'Choose a date and valid windows';
 end if;
 insert into public.slot_rules (date, time_window, blocked)
 select p_date, w, true from (select distinct unnest(p_windows) as w) windows
 on conflict (date, time_window) do update set blocked = true;
end $$;
revoke all on function public.block_schedule_windows(date,text[]) from public;
grant execute on function public.block_schedule_windows(date,text[]) to authenticated;

-- Claims prevent concurrent/retried sends from duplicating an accepted message.
-- An uncertain provider result stays claimed for manual review rather than retrying.
create table public.crew_sms_log (
 id uuid primary key default gen_random_uuid(),
 dedupe_key text not null unique,
 booking_id uuid references public.bookings(id) on delete set null,
 staff_id uuid not null references public.staff(id),
 state text not null default 'sending' check (state in ('sending','sent','failed','unknown')),
 created_at timestamptz not null default now(),
 sent_at timestamptz,
 provider_sid text
);
alter table public.crew_sms_log enable row level security;
revoke all on public.crew_sms_log from anon, authenticated;
grant select on public.crew_sms_log to authenticated;
grant all on public.crew_sms_log to service_role;
create policy admin_crew_sms_read on public.crew_sms_log for select to authenticated
 using ((select auth.jwt()->'app_metadata'->>'role') = 'admin');
commit;
```

### Nightly schedule SQL (separate, inactive review script)

`supabase/review/crew-nightly-schedule.sql`

```sql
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
```

### Full updated send-booking-confirmation Edge Function

`supabase/functions/send-booking-confirmation/index.ts`

```typescript
// LIVO — send-booking-confirmation (2026-11-23: estimates, location and preparation in confirmations)
// Stores a booking OR a quote request, saves the customer's details when they
// asked for it, and sends text + email confirmations (customer) and a new-job
// alert with photo links (LIVO).
// Deployment is handled separately by Claude after review.
//
// Secrets: TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM, RESEND_API_KEY, RESEND_FROM,
//          LIVO_ALERT_PHONE, LIVO_ALERT_EMAIL (where new-job alerts go)
//          SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto-injected)

import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";

const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers": "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
const money = (n: number) => "$" + Math.round(n);
const clip = (s: unknown, n = 500) => (typeof s === "string" ? s.trim().slice(0, n) : "");
const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" })[c]!);

interface Item { svcName: string; group: string; size: string; freq: string; price: number }
interface Payload {
  kind?: "booking" | "quote"; segment?: "residential" | "commercial";
  name: string; email: string; phone: string; business?: string; propertyNickname?: string;
  address?: string; access?: string; date: string; time: string;
  div?: string; sub?: string; tier?: string; service?: string;
  items: Item[]; total: number; firstTime: boolean;
  description?: string; notes?: string;
  photos?: string[]; save?: boolean; placeId?: string; session?: string;
  home?: { tier: string; fullBathrooms: number; halfBathrooms: number; city?: string };
  prep?: string[]; estimate?: number | null; location?: string;
}
// Optional structured home details, saved only with the customer's home.
const homeOf = (p: Payload) => {
  const h = p.home;
  if (!h || !['studio', '1bed', '2bed', '3bed', '4bed'].includes(h.tier) ||
      !Number.isInteger(h.fullBathrooms) || h.fullBathrooms < 0 || h.fullBathrooms > 99 ||
      !Number.isInteger(h.halfBathrooms) || h.halfBathrooms < 0 || h.halfBathrooms > 99) return null;
  return { tier: h.tier, fullBathrooms: h.fullBathrooms, halfBathrooms: h.halfBathrooms, city: clip(h.city, 80) };
};
// "Get ready for your crew" lines sent by the website (src/data/services.ts PREP); max 6, short text only
const prepOf = (p: Payload) => (Array.isArray(p.prep) ? p.prep : []).map((x) => clip(x, 140)).filter(Boolean).slice(0, 6);

const estimateOf = (p: Payload): number | null => typeof p.estimate === "number" && Number.isFinite(p.estimate) && p.estimate >= 0 ? Math.round(p.estimate) : null;
const estimateText = (p: Payload, estimate: number) => money(estimate) + (p.segment === "commercial" ? " + tax" : "");
const locationOf = (p: Payload) => clip(p.location, 160);
const serviceOf = (p: Payload) => clip(p.service, 120) || clip(p.items[0]?.group, 120);

function customerSms(kind: string, ref: string, when: string, p: Payload) {
  const service = serviceOf(p), estimate = estimateOf(p);
  if (kind === "quote") return [
    `LIVO: quote request received #${ref} for ${service}.`,
    estimate != null ? `Rough price from ${estimateText(p, estimate)}. Final price confirmed on site.` : "",
    "We'll text your quote, usually the same day. Questions? 888-802-LIVO",
  ].filter(Boolean).join("\n");
  return [
    `LIVO: booking received #${ref}`,
    when,
    `${service} · ${money(p.total)}, pay after the job`,
    "We'll text you to confirm your crew.",
    prepOf(p).length ? `Get ready: ${prepOf(p).slice(0, 2).join(" ")}` : "",
    "Full list in your email. Questions? 888-802-LIVO",
  ].filter(Boolean).join("\n");
}

function alertSms(kind: string, ref: string, when: string, p: Payload, photoCount: number) {
  const estimate = estimateOf(p);
  return [
    `NEW ${kind.toUpperCase()} #${ref} · ${p.segment === "commercial" ? "commercial" : "residential"}`,
    serviceOf(p),
    `${clip(p.business, 60) || p.name} · ${p.phone}`,
    when,
    locationOf(p) ? `Location: ${locationOf(p)}` : "",
    kind === "quote" && estimate != null ? `Rough price from ${estimateText(p, estimate)}` : "",
    photoCount ? `${photoCount} photos — see email` : "",
  ].filter(Boolean).join("\n");
}

async function sha256(s: string) {
  const b = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(s));
  return [...new Uint8Array(b)].map((x) => x.toString(16).padStart(2, "0")).join("");
}

Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return new Response("ok", { headers: cors });
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  try {
    const body = (await req.json()) as Payload;
    if (!body?.name || !body?.email || !/^\+1\d{10}$/.test(body?.phone ?? "")) return json({ error: "Missing name, email, or phone." }, 400);
    if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) return json({ error: "No services in order." }, 400);
    const kind = body.kind === "quote" ? "quote" : "booking";
    const segment = body.segment === "commercial" ? "commercial" : "residential";
    const photos = (body.photos ?? []).filter((p) => /^incoming\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{8,64}\.jpg$/.test(p)).slice(0, 10);

    const db = createClient(Deno.env.get("SUPABASE_URL")!, Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!);

    if (kind === "booking") {
      if (!/^\d{4}-\d{2}-\d{2}$/.test(body.date || "")) return json({ error: "Choose a valid date." }, 400);
      const { data: slots, error } = await db.rpc("slot_availability", { start_date: body.date, end_date: body.date });
      if (error) return json({ error: "Availability could not be checked. Please try again." }, 503);
      if (!slots?.some((s: { window: string; available: boolean }) => s.window === body.time && s.available))
        return json({ error: "That time is no longer available, please pick another." }, 409);
    }

    // ---- saved customer (only if asked, or already signed in) ----
    let customerId: string | null = null; let placeId: string | null = null;
    if (body.session) {
      const { data: s } = await db.from("customer_sessions").select("customer_id").eq("token_hash", await sha256(body.session)).gt("expires_at", new Date().toISOString()).maybeSingle();
      customerId = s?.customer_id ?? null;
    }
    const authenticatedCustomerId = customerId;
    if (body.save || customerId) {
      if (!customerId) {
        const { data: existing } = await db.from("customers").select("id").eq("phone", body.phone).maybeSingle();
        if (existing) customerId = existing.id; // not signed in: never overwrite an existing profile, only add the place
        else {
          const { data: c } = await db.from("customers").insert({ phone: body.phone, name: clip(body.name, 120), email: clip(body.email, 200), company: clip(body.business, 120) || null }).select("id").single();
          customerId = c?.id ?? null;
        }
      } else {
        await db.from("customers").update({ name: clip(body.name, 120), email: clip(body.email, 200), company: clip(body.business, 120) || undefined, updated_at: new Date().toISOString() }).eq("id", customerId);
      }
      if (customerId) {
        const addr = clip(body.address, 300);
        const { data: own } = body.placeId ? await db.from("places").select("id").eq("id", body.placeId).eq("customer_id", customerId).maybeSingle() : { data: null };
        const { data: same } = own ? { data: own } : await db.from("places").select("id").eq("customer_id", customerId).ilike("address", addr).maybeSingle();
        if (same) { placeId = same.id; if (authenticatedCustomerId && (body.access || homeOf(body) || body.propertyNickname)) await db.from("places").update({ ...(body.propertyNickname ? { label: clip(body.propertyNickname, 60) } : {}), ...(body.access ? { access_notes: clip(body.access, 300) } : {}), ...(homeOf(body) ? { home_details: homeOf(body) } : {}) }).eq("id", placeId).eq("customer_id", customerId); }
        else if (addr) {
          const { count } = await db.from("places").select("id", { count: "exact", head: true }).eq("customer_id", customerId);
          const label = clip(body.propertyNickname, 60) || clip(body.business, 60) || (segment === "commercial" ? "Business" : (count ?? 0) ? `Home ${(count ?? 0) + 1}` : "Home");
          const { data: p } = await db.from("places").insert({ customer_id: customerId, label, address: addr, segment, business: clip(body.business, 120) || null, access_notes: clip(body.access, 300) || null, home_details: homeOf(body) }).select("id").single();
          placeId = p?.id ?? null;
        }
      }
    }

    // ---- store the booking / quote ----
    const { data: booking, error: dbErr } = await db.from("bookings").insert({
      kind, segment, division: clip(body.div, 60), sub_service: clip(body.sub, 80), tier: clip(body.tier, 40),
      customer_name: clip(body.name, 120), customer_email: clip(body.email, 200), customer_phone: body.phone,
      business_name: clip(body.business, 120) || null,
      address: clip(body.address, 300) || null, access_notes: clip(body.access, 300) || null,
      visit_date: body.date, visit_time: clip(body.time, 40),
      items: body.items, total: kind === "quote" ? 0 : Math.max(0, Math.round(body.total)),
      first_time_discount: kind === "booking" && !!body.firstTime,
      description: clip(body.description, 2000) || null, notes: clip(body.notes, 1000) || null,
      photos, customer_id: customerId, place_id: placeId, status: "pending",
    }).select().single();
    // The database trigger repeats the check atomically, including concurrent requests.
    if (dbErr?.message.includes("slot_unavailable")) return json({ error: "That time is no longer available, please pick another." }, 409);
    if (dbErr) return json({ error: "Could not save request." }, 500);

    const ref = booking.id.slice(0, 8).toUpperCase();
    const nice = /^\d{4}-\d{2}-\d{2}$/.test(body.date) ? new Date(body.date + "T12:00:00Z").toLocaleDateString("en-CA", { weekday: "short", month: "short", day: "numeric", timeZone: "UTC" }) : body.date;
    const when = `${nice} · ${body.time}`;
    const service = clip(body.service, 120) || body.items[0].group;

    // ---- customer confirmation ----
    const sms = customerSms(kind, ref, when, body);
    const smsResult = await sendSms(body.phone, sms);
    const emailResult = await sendEmail(body.email, kind === "quote" ? `We got your LIVO quote request — #${ref}` : `Your LIVO booking — #${ref}`, customerHtml(kind, ref, when, { ...body, photos }));

    // ---- alert LIVO (with 7-day photo links) ----
    const links: string[] = [];
    for (const p of photos) {
      const { data } = await db.storage.from("quote-photos").createSignedUrl(p, 60 * 60 * 24 * 7);
      if (data?.signedUrl) links.push(data.signedUrl);
    }
    const alertTo = Deno.env.get("LIVO_ALERT_PHONE");
    if (alertTo) await sendSms(alertTo, alertSms(kind, ref, when, body, photos.length));
    const alertMail = Deno.env.get("LIVO_ALERT_EMAIL");
    if (alertMail) await sendEmail(alertMail, `New ${kind} #${ref} — ${service}`, alertHtml(kind, ref, when, { ...body, photos }, links));

    return json({ ok: true, ref, booking_id: booking.id, sms: smsResult, email: emailResult });
  } catch (e) {
    return json({ error: "Unexpected error.", detail: String(e) }, 500);
  }
});

function json(obj: unknown, status = 200) {
  return new Response(JSON.stringify(obj), { status, headers: { ...cors, "Content-Type": "application/json" } });
}

async function sendSms(to: string, bodyText: string) {
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"), token = Deno.env.get("TWILIO_AUTH_TOKEN"), from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) return { sent: false, reason: "twilio-not-configured" };
  const resp = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`, {
    method: "POST",
    headers: { Authorization: "Basic " + btoa(`${sid}:${token}`), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ To: to, From: from, Body: bodyText }),
  });
  const data = await resp.json();
  return resp.ok ? { sent: true, sid: data.sid } : { sent: false, reason: data.message };
}

async function sendEmail(to: string, subject: string, html: string) {
  const key = Deno.env.get("RESEND_API_KEY"), from = Deno.env.get("RESEND_FROM");
  if (!key || !from) return { sent: false, reason: "resend-not-configured" };
  const resp = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: { Authorization: `Bearer ${key}`, "Content-Type": "application/json" },
    body: JSON.stringify({ from, to, subject, html }),
  });
  const data = await resp.json();
  return resp.ok ? { sent: true, id: data.id } : { sent: false, reason: data.message };
}

const frame = (title: string, sub: string, inner: string) => `
  <div style="font-family:Arial,Helvetica,sans-serif;max-width:520px;margin:0 auto;color:#2C2C2C">
    <div style="background-color:#6B3FA0;background-image:linear-gradient(135deg,#6B3FA0,#4A2A73);padding:24px;border-radius:14px 14px 0 0">
      <h1 style="color:#fff;margin:0;font-size:22px">${title}</h1><p style="color:#e9dcf3;margin:6px 0 0">${sub}</p>
    </div>
    <div style="border:1px solid #eee;border-top:none;padding:24px;border-radius:0 0 14px 14px">${inner}</div>
  </div>`;

const emailLine = (label: string, value?: string) => value ? `<tr><th scope="row" align="left" style="vertical-align:top;color:#666;font-weight:400;padding:5px 12px 5px 0;white-space:nowrap">${esc(label)}</th><td style="padding:5px 0;overflow-wrap:anywhere">${esc(value).replace(/\n/g, "<br>")}</td></tr>` : "";

function requestDetails(kind: string, when: string, p: Payload) {
  return `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:12px 0">
    ${emailLine("Service", serviceOf(p))}${emailLine(kind === "quote" ? "Preferred date" : "Date", when)}${emailLine("Address", clip(p.address, 300) || "Not provided")}${emailLine("Access notes", clip(p.access, 300))}${emailLine("Location", locationOf(p))}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}
  </table>`;
}

function prepHtml(p: Payload) {
  const prep = prepOf(p);
  return prep.length ? `<div style="background:#F6F9D9;border-radius:10px;padding:14px 16px;margin:16px 0"><b style="font-size:15px">Get ready for your crew</b>
    <ul style="margin:8px 0 0;padding-left:18px;line-height:1.6">${prep.map((x) => `<li>${esc(x)}</li>`).join("")}</ul></div>` : "";
}

function customerHtml(kind: string, ref: string, when: string, p: Payload) {
  const details = requestDetails(kind, when, p);
  const footer = `<p style="color:#666;font-size:13px">${kind === "quote" ? "We text you your quote, usually the same day." : "We text you to confirm your crew."} Questions? Call <b>888-802-LIVO</b>.</p>`;
  if (kind === "quote") {
    const estimate = estimateOf(p);
    return frame("Quote request received", `Reference #${esc(ref)}`, `<p>Hi ${esc(p.name)}, thanks for asking LIVO for a quote.</p>
      ${details}
      <p style="background:#F3EEFA;border-radius:10px;padding:12px 14px">${estimate != null ? `<b>Rough price from ${estimateText(p, estimate)}</b> (final price confirmed on site)` : "<b>Price:</b> in your quote"}</p>
      <p style="background:#F6F9D9;border-radius:10px;padding:12px 14px"><b>What happens next</b><br>1. We look at your photos and details.<br>2. You get your quote by text and email, usually the same day.<br>3. Say yes and we lock in your date.</p>
      ${prepHtml(p)}${footer}`);
  }
  const rows = p.items.map((i) => `<tr><td style="padding:8px 0;border-bottom:1px solid #eee">${esc(i.group)}<br><span style="color:#777;font-size:13px">${esc(i.size)} · ${esc(i.freq)}</span></td>` +
    `<td align="right" style="padding:8px 0;border-bottom:1px solid #eee;font-weight:700;color:#6B3FA0">${money(i.price)}</td></tr>`).join("");
  return frame("Booking received", `Reference #${esc(ref)}`, `<p>Hi ${esc(p.name)}, thanks for booking with LIVO.</p>
    ${details}
    <table style="width:100%;border-collapse:collapse;margin:12px 0">${rows}</table>
    <table style="width:100%;border-collapse:collapse"><tr><td style="font-weight:800;font-size:18px;padding-top:10px">Total${p.firstTime ? " (first-booking discount applied)" : ""}</td><td align="right" style="font-weight:800;font-size:18px;padding-top:10px">${money(p.total)}</td></tr></table>
    ${p.notes ? `<p style="font-size:13px;line-height:1.5"><b>Notes:</b> ${esc(clip(p.notes, 1000))}</p>` : ""}
    ${prepHtml(p)}
    <p style="color:#666;font-size:13px">No payment now. <b>Pay after the job.</b></p>${footer}`);
}

function alertHtml(kind: string, ref: string, when: string, p: Payload, links: string[]) {
  const estimate = estimateOf(p);
  return frame(`New ${esc(kind)} #${esc(ref)}`, `${esc(p.segment ?? "")} · ${esc(serviceOf(p))}`, `
    <table style="font-size:14px">${emailLine("Name", p.name)}${emailLine("Business", p.business)}${emailLine("Phone", p.phone)}${emailLine("Email", p.email)}${emailLine("Address", p.address)}${emailLine("Access", p.access)}${emailLine("Location", locationOf(p))}${emailLine("When", when)}${emailLine("Size / quote", p.items[0].size)}${emailLine("How often", p.items[0].freq)}${kind === "booking" ? emailLine("Total", money(p.total)) : ""}${kind === "quote" && estimate != null ? emailLine("Rough price", `from ${estimateText(p, estimate)} (final price confirmed on site)`) : ""}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}${emailLine("Description", p.description)}${emailLine("Notes", p.notes)}</table>
    ${links.length ? `<p style="margin-top:16px;font-weight:700">Photos (links work for 7 days)</p>${links.map((u, i) => `<a href="${esc(u)}" style="display:inline-block;margin:0 8px 8px 0">Photo ${i + 1}</a>`).join("")}` : ""}`);
}
```

### Full admin-crew-text Edge Function

`supabase/functions/admin-crew-text/index.ts`

```typescript
import {
  fingerprint,
  json,
  requireAdmin,
  sendClaimed,
} from "../_shared/crew.ts";
import { type CrewJob, crewMessage } from "../_shared/crew-message.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let auth;
  try {
    auth = await requireAdmin(req);
  } catch {
    return json({ error: "Admin session required." }, 403);
  }
  try {
    const body = await req.json();
    if (
      !["preview", "send"].includes(body.action) ||
      !/^[0-9a-f-]{36}$/i.test(body.booking_id || "")
    ) return json({ error: "Choose a booking and action." }, 400);
    const { db } = auth;
    const { data: booking, error } = await db.from("bookings").select("*").eq(
      "id",
      body.booking_id,
    ).single();
    if (
      error || !booking || booking.kind !== "booking" ||
      booking.status === "cancelled" || !booking.crew_lead_id
    ) return json({ error: "Choose an active booking with a crew lead." }, 400);
    const { data: lead, error: staffError } = await db.from("staff").select(
      "id,phone,active",
    ).eq("id", booking.crew_lead_id).single();
    if (staffError || !lead?.active) {
      return json({ error: "Choose an active crew lead." }, 400);
    }
    const message = crewMessage(booking as CrewJob),
      hash = await fingerprint(message, lead.phone, lead.id);
    if (body.action === "preview") {
      return json({ message, phone: lead.phone, fingerprint: hash });
    }
    if (body.fingerprint !== hash) {
      return json({
        error: "Booking or crew details changed. Preview the text again.",
      }, 409);
    }
    if (!/^[0-9a-f-]{36}$/i.test(body.request_id || "")) {
      return json({ error: "A send request ID is required." }, 400);
    }
    const sent_at = await sendClaimed(
      db,
      `job:${booking.id}:${lead.id}:${hash}:${body.request_id}`,
      lead.id,
      booking.id,
      lead.phone,
      message,
    );
    const saved = await db.from("bookings").update({
      crew_notified_at: sent_at,
    }).eq("id", booking.id).select("id").single();
    if (saved.error) {
      return json({
        error:
          "Text accepted, but booking timestamp could not be saved. Retry this same request to repair it.",
      }, 500);
    }
    return json({ sent_at });
  } catch (e) {
    return json({
      error: e instanceof Error ? e.message : "Could not send crew text.",
    }, 500);
  }
});
```

### Full crew-next-day Edge Function

`supabase/functions/crew-next-day/index.ts`

```typescript
import { json, requireAdmin, sendClaimed } from "../_shared/crew.ts";
import {
  type CrewJob,
  nextDate,
  nightlyMessage,
  vancouverParts,
} from "../_shared/crew-message.ts";
Deno.serve(async (req) => {
  if (req.method === "OPTIONS") return json({});
  if (req.method !== "POST") return json({ error: "Use POST." }, 405);
  let auth;
  try {
    auth = await requireAdmin(req);
  } catch {
    return json({ error: "Admin session required." }, 403);
  }
  try {
    // Only the dedicated scheduler admin may invoke this bulk sender.
    if (auth.user.id !== Deno.env.get("CREW_SCHEDULER_USER_ID")) {
      return json({ error: "Scheduler admin required." }, 403);
    }
    const local = vancouverParts();
    if (local.hour !== 19) return json({ skipped: true });
    const date = nextDate(local.date), { db } = auth;
    const all = async (
      table: string,
      select: string,
      filter: (query: any) => any,
    ) => {
      const rows: any[] = [];
      for (let start = 0;; start += 500) {
        const { data, error } = await filter(db.from(table).select(select))
          .order("id").range(start, start + 499);
        if (error) throw new Error("Could not load next-day schedule.");
        rows.push(...data);
        if (data.length < 500) return rows;
      }
    };
    const [staff, jobs] = await Promise.all([
      all("staff", "id,phone", (q) => q.eq("active", true)),
      all(
        "bookings",
        "id,kind,status,crew_lead_id,customer_name,visit_date,visit_time,address,access_notes,items,sub_service,division",
        (q) =>
          q.eq("kind", "booking").neq("status", "cancelled").eq(
            "visit_date",
            date,
          ).not("crew_lead_id", "is", null),
      ),
    ]);
    let sent = 0;
    const failed: string[] = [];
    for (const lead of staff) {
      const assigned = jobs.filter((j) =>
        j.crew_lead_id === lead.id
      ) as CrewJob[];
      if (!assigned.length) continue; // Being assigned as a lead defines crew leads; role remains manager/supervisor/crew.
      try {
        await sendClaimed(
          db,
          `nightly:${date}:${lead.id}`,
          lead.id,
          null,
          lead.phone,
          nightlyMessage(date, assigned),
        );
        sent++;
      } catch {
        failed.push(lead.id);
      }
    }
    return json({ date, sent, failed }, failed.length ? 500 : 200);
  } catch {
    return json({ error: "Could not process next-day crew texts." }, 500);
  }
});
```

### Full shared authentication and Twilio implementation

`supabase/functions/_shared/crew.ts`

```typescript
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.86.0";
export const cors = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type",
  "Access-Control-Allow-Methods": "POST, OPTIONS",
};
export const json = (value: unknown, status = 200) =>
  new Response(JSON.stringify(value), {
    status,
    headers: { ...cors, "Content-Type": "application/json" },
  });
export function serverDb() {
  return createClient(
    Deno.env.get("SUPABASE_URL")!,
    Deno.env.get("SUPABASE_SERVICE_ROLE_KEY")!,
    { auth: { persistSession: false, autoRefreshToken: false } },
  );
}
export async function requireAdmin(req: Request) {
  const token = req.headers.get("Authorization")?.match(/^Bearer (.+)$/i)?.[1];
  if (!token) throw new Error("Admin session required.");
  const db = serverDb();
  const { data, error } = await db.auth.getUser(token);
  if (error || data.user?.app_metadata?.role !== "admin") {
    throw new Error("Admin session required.");
  }
  return { db, user: data.user };
}
export async function fingerprint(
  message: string,
  phone: string,
  lead: string,
) {
  const bytes = await crypto.subtle.digest(
    "SHA-256",
    new TextEncoder().encode(JSON.stringify([message, phone, lead])),
  );
  return [...new Uint8Array(bytes)].map((n) => n.toString(16).padStart(2, "0"))
    .join("");
}
export async function sendClaimed(
  db: ReturnType<typeof serverDb>,
  key: string,
  staffId: string,
  bookingId: string | null,
  to: string,
  body: string,
) {
  if (!/^\+[1-9]\d{7,14}$/.test(to)) throw new Error("Crew phone is invalid.");
  const sid = Deno.env.get("TWILIO_ACCOUNT_SID"),
    token = Deno.env.get("TWILIO_AUTH_TOKEN"),
    from = Deno.env.get("TWILIO_FROM");
  if (!sid || !token || !from) {
    throw new Error("Crew texting is not configured.");
  }
  const { data: claim, error } = await db.from("crew_sms_log").insert({
    dedupe_key: key,
    staff_id: staffId,
    booking_id: bookingId,
  }).select("id").single();
  if (error?.code === "23505") {
    const { data: existing, error: readError } = await db.from("crew_sms_log")
      .select("state,sent_at").eq("dedupe_key", key).single();
    if (!readError && existing?.state === "sent") {
      return existing.sent_at as string;
    }
    throw new Error(
      "This send is already processing or needs review. Check the SMS log before sending again.",
    );
  }
  if (error || !claim) throw new Error("Could not reserve crew text.");
  let response: Response;
  try {
    response = await fetch(
      `https://api.twilio.com/2010-04-01/Accounts/${sid}/Messages.json`,
      {
        method: "POST",
        headers: {
          Authorization: "Basic " + btoa(`${sid}:${token}`),
          "Content-Type": "application/x-www-form-urlencoded",
        },
        body: new URLSearchParams({ From: from, To: to, Body: body }),
        signal: AbortSignal.timeout(20000),
      },
    );
  } catch {
    await db.from("crew_sms_log").update({ state: "unknown" }).eq(
      "id",
      claim.id,
    );
    throw new Error(
      "Provider response was uncertain. Check the SMS log before trying another send.",
    );
  }
  const result = await response.json().catch(() => null);
  if (!response.ok || !result?.sid) {
    await db.from("crew_sms_log").update({
      state: response.status >= 500 || response.ok ? "unknown" : "failed",
    }).eq("id", claim.id);
    throw new Error(
      "Crew text was not confirmed. Check the SMS log and provider before retrying.",
    );
  }
  const sent_at = new Date().toISOString();
  const saved = await db.from("crew_sms_log").update({
    state: "sent",
    sent_at,
    provider_sid: result.sid,
  }).eq("id", claim.id).select("id").single();
  if (saved.error) {
    throw new Error(
      "Text accepted, but logging failed. Check the provider before sending again.",
    );
  }
  return sent_at;
}
```

### Full shared message builders

`supabase/functions/_shared/crew-message.ts`

```typescript
export type CrewJob = {
  id: string;
  kind: string;
  status: string;
  crew_lead_id: string | null;
  customer_name: string;
  visit_date: string;
  visit_time: string;
  address: string | null;
  access_notes: string | null;
  items: unknown;
  sub_service?: string;
  division?: string;
  crew_notified_at?: string | null;
};
const clean = (s: unknown) =>
  typeof s === "string" ? s.replace(/\s+/g, " ").trim() : "";
export function service(job: CrewJob) {
  const items = Array.isArray(job.items) ? job.items : [job.items];
  const item = items.find((i) =>
    i && typeof i === "object" && clean(i.svcName || i.name) &&
    !["Travel fee", "Admin price adjustment"].includes(
      clean(i.svcName || i.name),
    )
  );
  return clean(item?.svcName || item?.name) || clean(job.sub_service) ||
    clean(job.division) || "Service";
}
export function dayDate(date: string) {
  return new Date(date + "T12:00:00Z").toLocaleDateString("en-CA", {
    weekday: "long",
    month: "short",
    day: "numeric",
    year: "numeric",
    timeZone: "UTC",
  });
}
export function crewMessage(job: CrewJob) {
  const names = clean(job.customer_name).split(" ");
  const customer = names[0] +
    (names.length > 1 ? " " + names[names.length - 1][0] : "");
  return `LIVO job: ${service(job)}, ${dayDate(job.visit_date)}, ${
    clean(job.visit_time)
  }. ${
    clean(job.address) || "Address not provided"
  }. Customer: ${customer}. Access: ${
    clean(job.access_notes) || "None"
  }. Reply OK to confirm.`;
}
export function vancouverParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (key: string) => parts.find((p) => p.type === key)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    hour: Number(get("hour")),
  };
}
export function nextDate(date: string) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
}
export function area(address: string | null) {
  const cities = [
    "Port Coquitlam",
    "Coquitlam",
    "Port Moody",
    "Burnaby",
    "New Westminster",
    "Maple Ridge",
    "Pitt Meadows",
    "North Vancouver",
    "West Vancouver",
    "Vancouver",
    "Surrey",
    "Richmond",
    "Delta",
    "Langley",
    "Abbotsford",
    "Mission",
    "White Rock",
    "Tsawwassen",
    "Chilliwack",
    "Bowen Island",
    "Lions Bay",
    "Anmore",
    "Belcarra",
  ];
  return cities.sort((a, b) => b.length - a.length).find((city) =>
    new RegExp(`(?:^|[,\\s])${city}(?:$|[,\\s])`, "i").test(address || "")
  ) || "Area not provided";
}
export function nightlyMessage(date: string, jobs: CrewJob[]) {
  const order = [
    "Morning",
    "Early Turnover",
    "Standard Turnover",
    "Midday",
    "Late Turnover",
    "Afternoon",
    "Agree a visit time",
  ];
  return `LIVO jobs for ${dayDate(date)}:\n` +
    [...jobs].sort((a, b) =>
      order.indexOf(a.visit_time) - order.indexOf(b.visit_time) ||
      a.id.localeCompare(b.id)
    ).map((j) => `${clean(j.visit_time)} · ${service(j)} · ${area(j.address)}`)
      .join("\n");
}
```
