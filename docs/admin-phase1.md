# Phase 1 admin setup and review

Static Astro pages inside the existing site. No adapter, server runtime, redirects, or build-mode changes. All data access uses the browser Supabase SDK and RLS. Project: `dlzmkkmnmrbvxoazzbpi` (LIVE). No SQL in this branch has been applied by Codex.

## Numbered deployment steps

1. **Back up first.** In the Supabase dashboard, confirm the project ID and a current restorable database backup. Export a separate logical backup if required by your backup process; record the restore instructions and test recovery in an isolated environment. Keep copies of existing schema/policies and private Storage objects separately as database backups do not contain the photo files. Do not proceed until satisfied with recovery.
2. **Review existing schema.** Live already contains `bookings`, `customers`, `places` (including `home_details`), `login_codes`, and `customer_sessions`. Do not re-run old `0001`/`0002` migrations: their repository comments/history are older than the deployed schema. There are no changes to existing column definitions, existing Edge Functions, My LIVO sessions, or public booking behavior.
3. **Run the admin migrations in order.** Review each file, then paste its complete SQL into the SQL Editor for this project, or apply via your controlled migration process. Each is transactional. Record completion; do not re-run completed files. If the first five are already applied, review and run only the new INSERT policy file for booking creation.
   1. `20261129003920_admin_phase1_staff.sql`
   2. `20261129004154_admin_phase1_customer_details.sql`
   3. `20261129004157_admin_phase1_booking_fields.sql`
   4. `20261129004201_admin_phase1_indexes.sql`
   5. `20261129004204_admin_phase1_policies.sql`
   6. `20261201060548_admin_phase1_bookings_insert.sql`
4. **Optionally seed staff.** Edit the three names, E.164 phone numbers, roles, and active flags in `supabase/seeds/admin_phase1_staff_examples.sql`. Run it once after migrations. It is deliberately outside migrations; it is not auto-run. Staff can later be maintained in the Supabase Table Editor. There is no Team screen.
5. **Create your admin login.** In Supabase Authentication → Users, create your email/password user (confirm the email through the trusted dashboard flow). Then use the SQL Editor to assign trusted application metadata, replacing the UUID with your exact Auth user ID:
   ```sql
   update auth.users
   set raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || '{"role":"admin"}'::jsonb
   where id = 'YOUR-AUTH-USER-UUID'::uuid;
   ```
   Preserve other metadata. Never put this role in `user_metadata`. Sign out and sign in again after any role change so the JWT refreshes. Removing the role does not instantly invalidate an already-issued JWT; use your Auth session revocation process and token expiry when offboarding. This setup SQL is an intentional manual account operation, not a migration or seed.
6. **Test the branch on your phone.** Open the verified PR #28 deploy preview at `https://deploy-preview-28--darling-marigold-ff0def.netlify.app/admin/login`. The direct `admin-phase1--…` branch alias returned 404; Netlify created a working PR deploy preview instead. Follow “Explore example data” to `/admin?demo=1` first. This mode is only available off the production domain, uses fictional data in sessionStorage, and makes no database requests. Changes stay in this browser tab/session. Carry `demo=1` on all admin detail links. Close the tab or clear `livo-admin-demo` to reset. Production ignores `demo=1` and requires authentication.
7. **Test access and RLS.** Before using real operations, sign in with your admin account and verify data loads after migrations. A signed-out visitor and an authenticated non-admin must redirect to `/` on every protected admin page. With a publishable-key REST client, verify anonymous/non-admin SELECT returns no rows from the new tables or booking/customer/place data, and INSERT/UPDATE/DELETE cannot affect new tables. A non-admin setting `user_metadata.role=admin` must remain denied. Verify an admin can read/update permitted data. RLS, not the hidden UI, is the security boundary. The static HTML shell itself is public and contains no customer data.
8. **Test controlled actions.** Fixture mode supports status, assignment, rescheduling, cancel confirmation, payment state, notes/tags, filters/search, and customer history. Use it before any live write. Preview real sign-in uses LIVE Supabase; the banner says so. Only change an explicitly chosen booking if you intend a real operational update. Verify changes reload, a cancelled job leaves today's totals, and travel is not added twice. Quotes cannot be marked paid. There are no automatic SMS/email actions.
9. **Review before main.** Only `admin-phase1` is pushed. Review the diff and phone preview; production deployment/merging requires a separate decision. The build command remains `npm run build`, publish directory remains `dist`.

## Dashboard rules

- Service timezone is `America/Vancouver`, independently of the phone timezone. All money is CAD, matching the existing whole-dollar integer total.
- Today means jobs scheduled for today's local date. Cancelled jobs and quote requests are excluded from job/money cards.
- Earned today sums today's paid jobs. Booked today sums all today's non-cancelled jobs. It means service date, not request creation date. Unpaid (all dates) sums explicitly unpaid non-cancelled bookings across dates; historical NULL payments show Unknown and are excluded.
- Booked count includes pending/confirmed; Not arrived is an overlapping attention count, not an additional status. On site is `in progress`; Done is `completed`.
- Lateness uses optional agreed `scheduled_start_at`. Otherwise it starts after the arrival window ends: Morning 10:30, Midday 13:30, Afternoon 16:30, Early Turnover 13:00, Standard Turnover 15:00, Late Turnover 16:00. Unrecognized windows need an agreed time. Pending/confirmed only; no GPS or automatic arrival tracking. Mark On site when the crew arrives. Today refreshes its clock every minute; reload to fetch changes made on another device.
- City is inferred from address using whole city names, longest first (Port Coquitlam must not match Coquitlam). No travel fee in the seven specified cities. Known other cities show +$35 travel; ambiguous/missing cities show Check city. Tags are informational and never mutate existing totals. Existing Travel fee line items remain included in stored totals.
- Customer directory combines saved profiles and booking snapshots by normalized phone. Explicit customer links also connect history. Shared/recycled phone numbers can combine histories; no automatic account creation or historical database relinking occurs. Saved addresses come only from places; booking addresses are shown separately. Total spent sums paid non-cancelled bookings only.
- Existing statuses are retained: pending → Booked, confirmed → Confirmed, in progress → On site, completed → Done, cancelled → Cancelled.

## Local verification

Run `npm ci`, `npm run build`, and `node --test tests/admin-model.test.ts`. For local previews use `npm run dev -- --host 0.0.0.0`; on the same Wi-Fi open the printed LAN URL plus `/admin?demo=1`. The deploy preview is preferable for phone testing outside the LAN.

For an isolated PostgreSQL migration/RLS test (never connects to Supabase), run `npm install --prefix validation/sql-runtime --no-package-lock @electric-sql/pglite@0.6.1`, then `node tests/admin-rls.cjs`. This bootstraps a minimal existing schema in memory, applies the six admin migrations plus editable example seed there, and verifies admin writes, non-admin/anonymous denial, role/tag constraints, and forged user-metadata denial. It complements, rather than replaces, testing the owner's actual project after review.

Database/RLS integration checks require the owner's applied migrations and controlled test accounts. No live mutation is needed for fixture UI tests. Do not run `supabase db push`, migration apply tools, or seed commands as part of an automated preview build.

## Admin-created bookings

`/admin/bookings/new` opens from Today, Bookings, and a customer page. A customer link prefills their contact details and a saved or previous address. Existing customer/place records are linked by normalized phone and matching saved address; the form never creates or edits My LIVO profiles.

Service options, add-ons, times and suggested prices are serialized from `services.ts` at build time. The final price is editable and stored in whole CAD dollars, matching the existing integer `total` column. An explicit price-adjustment item reconciles catalogue line items with an overridden total. Quote-based services require an agreed price. Exact 24-hour times are stored with a Vancouver-time `scheduled_start_at`; recognized arrival windows retain their original label.

Saving inserts directly into `bookings` as `kind = 'booking'`, `status = 'confirmed'`, and `is_paid = false`. It does not call the booking-confirmation Edge Function, Twilio or Resend. The new INSERT migration must be reviewed and applied manually before live creation works. Nothing in this branch applies SQL automatically. A stable UUID prevents duplicate bookings when retrying a request whose response was lost.

Customer booking rows open the existing booking detail page. Cancellation is available from the row menu or the red button at the bottom of booking details; both require “Are you sure?” confirmation and send no notifications.

Run `node --test tests/admin-model.test.ts tests/admin-new-booking.test.ts` for the 11 local model/validation tests. `node tests/admin-rls.cjs` now also verifies the new admin INSERT policy, including rejection of anonymous/non-admin users and forged user metadata, entirely in isolated PostgreSQL.

## Nullable booking response regression

Legacy records can have NULL address, division, sub-service, crew, notes, payment state and agreed start. They are not rejected or passed through new-booking validation. The previous city display helper assumed the nullable address was a string and threw while rendering the list. A failed row could leave the previous zero result count visible.

The display helpers now accept null/unknown optional metadata and JSON item shapes. Payment NULL remains Unknown, Morning remains a valid arrival-window label, and unknown windows show Time needed. Each booking is retained even if optional display details fail; the list shows both matching and loaded record counts.

`tests/fixtures/booking-live-row.json` contains synthetic contact values with the full database response shape. Run `node --test tests/admin-model.test.ts tests/admin-new-booking.test.ts tests/admin-booking-tabs.test.ts tests/admin-live-records.test.ts` for the 19 model/validation regressions.

The browser regression explicitly uses the **non-demo Auth/REST loading path**: it intercepts Auth and REST HTTP responses, returns 32 full-shape rows with HTTP 200 and `content-range: 0-31/32`, and verifies Past 31, Cancelled 1, all row IDs, payment Unknown, nullable metadata, booking detail navigation, and phone/desktop accessibility. It never contacts live Supabase or performs writes.

Optional local browser setup (in a separate terminal, run the site preview on port 4328 first):

```powershell
npm install --prefix validation/browser-runtime --no-package-lock playwright@1.62.1 axe-core@4.10.3
node validation/browser-runtime/node_modules/playwright/cli.js install chromium
node tests/admin-live-bookings.browser.cjs
```

Set `ADMIN_BASE` to the deploy-preview origin to run the same intercepted-response regression against deployed assets. Optional `LIVO_PLAYWRIGHT_MODULE`, `LIVO_CHROME_PATH`, and `LIVO_AXE_PATH` environment variables can select an existing browser runtime. No admin credentials are needed; the synthetic session is used only with intercepted Auth responses.
