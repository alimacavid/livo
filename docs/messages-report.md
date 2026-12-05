# LIVO Messages — Step 2

Branch: `admin-messages`, from current main `7034738`.

[PR #44](https://github.com/alimacavid/livo/pull/44) · [Netlify example-data preview](https://deploy-preview-44--darling-marigold-ff0def.netlify.app/admin/messages?demo=1). Draft PR targets
`v1.0` per AGENTS.md; do not merge.

No live migrations were applied, no Edge Functions were deployed and no real
texts were sent. `send-booking-confirmation` is unchanged.

## What is included

- `/admin/messages`, with the existing sidebar icon and mobile More entry
  enabled. Newest-first log, Vancouver dates/times, recipient name/phone, type,
  preview, Sent/Failed status, full text/error detail. A temporary Sending state
  protects against resending an in-flight or uncertain request.
- All/Crew/Customers/Failed filters, the shared forgiving smart search, and
  correct singular/plural wording. Search covers all stored/imported log rows,
  not just the first 200. The page loads new Twilio history automatically; Load
  earlier Twilio texts walks the older pages, 100 records at a time.
- New message: shared smart contact picker (including archived booking contacts
  and staff; applicants excluded), or a manually entered Canadian/US number.
  Editable text → preview → existing LIVO in-page confirmation → send. No native
  browser pop-ups.
- Booking Text crew and Text customer actions. Unsaved booking edits must be
  saved/discarded before a text preview. Crew text uses the saved service, date,
  current session hours, street/#unit/city, customer first name, access notes
  and customer job notes. `admin_notes` is deliberately excluded.
- Crew recipients come from the booked team's **dated** roster, including its
  lead; the legacy crew lead remains a fallback. Missing/invalid phones are
  explicitly listed and skipped; a shared phone gets one text. Preview includes
  the actual recipients and is editable.
- Schedule and Team-up have Text crew on job cards and session cells, including
  weekly/monthly session controls. If a session contains several jobs, choose a
  job first: a crew receives only its own customer's job details, not every
  team's addresses/access notes.
- Customer templates: Reminder for tomorrow, Crew is on the way, Running late,
  Custom. Templates use the actual booking date/session; they never invent an
  arrival estimate. Customer sends from 9pm–8am America/Vancouver show a warning
  in preview/confirmation, and the Edge Function enforces confirmation too.
  Timezone calculations use IANA data, not a fixed UTC offset.
- Twilio import includes prior and automatic **outbound** texts from
  `TWILIO_FROM`, as Ali requested. Inbound replies/STOP records are not imported
  or handled. Known crew/customers/booking contacts are matched by phone;
  unknown destinations remain Other, shown under All. Imported history has no
  invented sending-admin attribution or booking association. Existing new-admin
  log links and actor IDs are preserved when refreshing a known Twilio SID.

## Backend for Claude to review and roll out

### Migration — not applied

`supabase/migrations/20261205074231_admin_text_messages.sql`

- Creates `public.text_messages`: recipient snapshot, E.164 phone,
  booking/person/customer links, type/template/body, status, Twilio SID/provider
  status/error, source, authenticated sending-admin ID and timestamps.
- Admin-only SELECT using the existing `app_metadata.role = 'admin'` rule. No
  anonymous access. Authenticated clients cannot insert/update/delete the audit
  log. All writes occur in the Edge Function using service-role credentials.
- `admin_reserve_texts`: service-role-only, atomic batch reservation protected
  by a shared transaction advisory lock. All admins together may reserve **30
  destination messages in a rolling 60 seconds**. Failed sends consume slots
  too. Repeating the same request ID/phones/body returns the existing result
  instead of sending twice. A changed request body is rejected. Groups larger
  than 30 are refused.
- `admin_import_texts`: service-role-only import/upsert by Twilio SID.
  Refreshing delivery status cannot overwrite original recipient attribution or
  booking/person/customer links.
- `admin_finish_text`: service-role-only finalization. A shared lock and SID
  merge handle a history refresh arriving before a send response, preserving the
  admin reservation and avoiding a duplicate imported row.
- Foreign-key deletion retains the audit record and recipient/body snapshots.
  Indexed by newest time, foreign keys and rate-limit time.

Full SQL is in the migration file; this is the only new migration in this PR. It
was executed only in an isolated, in-memory PGlite/PostgreSQL test, never in
live Supabase.

### New Edge Function — not deployed

Entry: `supabase/functions/admin-texts/index.ts`

Supporting code:

- `supabase/functions/admin-texts/handler.ts`
- `supabase/functions/_shared/admin-text-model.ts`
- Existing unmodified `supabase/functions/_shared/crew.ts` supplies verified
  admin authorization and the server-only Supabase client.

Actions are `send` and `history`. Every non-OPTIONS request verifies the bearer
token with Supabase `getUser()` and requires the server-controlled admin role.
Saved contact phones/names are resolved server-side, and a phone changed since
preview causes rejection. New numbers accept 10-digit Canadian/US formats and
normalize to `+1…`; invalid/foreign manual numbers are rejected. Historical
E.164 destinations can still be retained.

The function uses the **existing** secrets `TWILIO_ACCOUNT_SID`,
`TWILIO_AUTH_TOKEN`, `TWILIO_FROM`, plus standard server
`SUPABASE_URL`/`SUPABASE_SERVICE_ROLE_KEY`. No secrets are put in the browser or
printed. History pagination is restricted to the configured Twilio account and
official API host; inbound texts and other sender numbers are excluded.

Reserve/log first → call Twilio once per recipient → persist each success or
failure. Missing provider configuration and provider rejection are logged as
failed sends. An uncertain network timeout is explicitly marked “Delivery
unconfirmed”; a retry using the same request ID will not dispatch again. An
audit-write failure after sending is surfaced as uncertain and never triggers an
automatic second send. A successful crew send also updates the existing booking
`crew_notified_at` compatibility field.

**Claude's rollout order:**

1. Review/apply only this PR's Messages migration.
2. Confirm the existing Twilio sender/secrets are configured.
3. Deploy **only `admin-texts`**, with JWT verification enabled (do not use
   `--no-verify-jwt`):

```powershell
supabase functions deploy admin-texts --project-ref dlzmkkmnmrbvxoazzbpi
```

4. Check a non-admin request is rejected and perform one authorized send to
   Ali's own test number.
5. No other function needs deployment; especially do not redeploy
   `send-booking-confirmation`.

The current live-backed preview cannot send or load the new log until that
backend rollout. Use `/admin/messages?demo=1` for the fully working, clearly
marked example-data preview before rollout. It makes no Supabase/Twilio calls
and says “Simulate send”.

### Status/history boundaries

- **Sent** means accepted by Twilio, not proof of delivery. The provider
  status/error appears in full details; Refresh/older-history import updates
  known SIDs when Twilio reports failure. This PR adds no delivery webhook or
  inbound/STOP automation.
- Initial history sync reads the latest 100 matching-sender records. Use Load
  earlier Twilio texts to import the rest; search can cover those older messages
  after import. This is explicit rather than silently presenting a partial
  history as complete.
- Twilio history can only include records/bodies Twilio still retains;
  deleted/redacted provider history cannot be reconstructed. Unknown names show
  the destination phone. Non-phone destinations that cannot be represented as
  E.164 are counted and reported as skipped. Empty media-message bodies have a
  placeholder; media/replies are outside this step.
- Long texts can be billed as several SMS segments. The 30/minute limit counts
  recipient messages/API sends, not billing segments.
- If a provider timeout or persistence failure leaves delivery uncertain,
  inspect the Twilio history before starting a **new** send. A pending/failed
  attempt is never automatically resent.

## Files changed

New UI/data/model: `src/pages/admin/messages.astro`,
`src/lib/admin/messages-ui.ts`, `messages-data.ts`, `message-model.ts`,
`src/styles/messages.css`.

Integration: `src/components/admin/Navigation.astro`, `src/lib/admin/app.ts`,
`roster-ui.ts`.

Shared smart search: `src/lib/admin/smart-search.ts` now portals suggestions
inside a parent modal when present, and includes additional groups such as Crew.
Keyboard/typo behavior is retained.

Backend/migration: the three new function/shared files above and
`20261205074231_admin_text_messages.sql`. Existing sending functions are
unchanged.

Tests: `tests/messages.test.ts`, `messages.edge.test.ts`, `messages-sql.cjs`,
`messages.browser.cjs`. Screenshots/test output are outside the repository.

## Validation

- Build passes: 36 HTML pages including 404.
- 118 unit tests pass, including phones, Vancouver quiet-hour boundaries,
  templates/units/notes, dated crew recipients and skipped phones, session
  spans, history URL restrictions, admin denial, quiet-hour enforcement, partial
  failures, request idempotency and rate limiting.
- Deno type-check and mocked Edge integration test pass: saved contact
  resolution, changed-phone rejection, provider acceptance/rejection logging,
  outbound history import, unsafe cursor denial and non-admin denial. No actual
  HTTP reaches Auth, DB or Twilio.
- Isolated PostgreSQL migration test passes: schema, admin-only read access,
  non-admin/anonymous denial, service-only RPCs, no client log mutation,
  idempotency, 30/min rolling limit, history upsert and preserved attribution.
- Desktop 1440px/phone 390px browser checks: search/filters/details,
  customer/crew contact suggestions inside modal, preview/edit, quiet
  warning/confirmation/Esc/focus, example-data sends, mixed success/failure,
  booking templates and missing-phone preview, Schedule/Team-up actions. Axe
  WCAG 2.2 AA and horizontal-overflow checks pass in tested states. All external
  API calls are blocked in these checks.

## Ali's short test list

Before Claude's rollout, use the preview's **example-data** links; sends are
simulated. After rollout, use only your own test number for the real send check.

1. Open Messages. Try All, Crew, Customers and Failed. Search a name or part of
   a phone number; open a row and check the full text/error.
2. Choose New message. Find a customer or crew member, then check the name and
   phone. Also try typing a phone directly.
3. Write a message, choose Preview, then Edit. Check your words are kept. Choose
   Send, then Cancel; nothing should send.
4. Open a booking and choose Text crew. Check every recipient and the
   skipped-phone list, the #unit/address, service, date, times and notes.
5. Choose Text customer and try all four templates. Edit the words. Before 8am
   or after 9pm Vancouver time, check that sending warns you first.
6. Try Text crew on a Team-up job and a Schedule session. If several jobs are in
   the session, choose the correct job and check that crew's recipients.
7. After Claude's backend rollout, send one short message to **your own test
   number**. Check it arrives, appears once in Messages with Sent, opens
   correctly, and stays single after Refresh. Load earlier Twilio texts to check
   prior automatic texts are included.

References:
[Supabase Edge authorization](https://supabase.com/docs/guides/functions/auth),
[Twilio Messages API and status meanings](https://www.twilio.com/docs/messaging/api/message-resource).

## Deployed preview verification

- PR #44 preview: https://deploy-preview-44--darling-marigold-ff0def.netlify.app/admin/messages?demo=1
- Netlify passed; all 35 normal HTML routes returned HTTP 200 (36 build pages including 404).
- The full Messages browser suite passed against the deployed preview at 1440px and 390px, including crew/customer contact suggestions, error detail, confirmation focus/Esc, quiet-hours warning, partial simulated failures, and booking/Schedule/Team-up entry points. No external Supabase/Twilio requests were allowed.
- Existing smart-search browser regression also passed on desktop and phone after the shared modal-portal/group change.
- Deployed screenshots are outside the repo in `../messages-preview-screenshots/`: `messages-1440.png`, `messages-390.png`, `text-crew-1440.png`, `text-crew-390.png`, `text-confirm-1440.png`, `text-confirm-390.png`. Netlify's external review toolbar is hidden only in the isolated browser tests.
- Example fixture initialization is restricted to the top-level page so it does not access storage in Netlify's sandboxed review frames.

Final loading-race regression: Preview intercepts form submission immediately, before contact lookup finishes, so it cannot navigate or put the draft text into a URL. Manual phone entry remains usable while contacts load or if lookup fails.
