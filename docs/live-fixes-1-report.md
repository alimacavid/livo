# Live fixes 1

Branch `live-fixes-1`, from main `93e4ed2`. Draft [PR #43](https://github.com/alimacavid/livo/pull/43), targeting `v1.0` as required by AGENTS.md. [Netlify preview](https://deploy-preview-43--darling-marigold-ff0def.netlify.app). No merge, SQL application, function deployment, live booking/application submission, recovery email, or live password change.

## Public booking

The final editable City is checked against `NO_FEE_CITIES` and `OTHER_CITIES` from `src/data/services.ts`, before Continue and again before submitting. Matching ignores case, surrounding spaces and repeated spaces. An unsupported city stays on the address step with “Sorry, we don't serve [city] yet” and an Areas link; other answers are retained. Travel is recalculated from that final city using the existing fee and city lists. Unsupported cities no longer display “No travel fee”. Catalogue prices are unchanged. This is browser validation; the booking Edge Function is unchanged.

Files: `src/pages/book.astro`, `src/lib/service-area.ts`.

## Careers keyboard access

Added root scroll padding, control scroll margins, 48px day-chip targets, and a focus/visual-viewport handler to keep the focused control between the sticky header and footer actions. Worker shifts and application validation are unchanged.

Files: `src/styles/careers.css`, `src/lib/careers-form.ts`.

## Admin counts

One shared `plural()` helper handles CRM customer/request counts, booking-list result counts, global search, suggestion announcements, address suggestions and People matching-person counts. Existing labels without counts stay plural.

Files: `src/lib/admin/plural.ts`, `app.ts`, `smart-search.ts`, `address-autocomplete.ts`, `roster-ui.ts`.

## Admin password recovery

`/admin/login` has Forgot password → an email form. `resetPasswordForEmail` always requests the exact production redirect `https://livoland.com/admin/reset`, including when requested from a preview. The neutral success message is identical for known and unknown accounts. Rate-limit/network failures have in-page messages; no browser alert/confirm/prompt.

`/admin/reset` explicitly consumes Supabase's implicit recovery fragment, removes it from the URL, verifies the user with Supabase and checks server-controlled `app_metadata.role === 'admin'`. A separate, non-persistent recovery client never overwrites the normal admin session. Missing/expired/used/non-admin links show a clear message and Send a new link. Passwords require 12 characters and matching confirmation, with a passphrase-strength hint. The user is revalidated immediately before updating. Success clears the recovery and normal local admin sessions and offers Sign in. Recovery credentials are not persisted; reloading the cleaned URL requires a new link. Normal login redirect destinations cannot loop back into either auth page.

Supabase's email reset API is account-based, not role-filtered: it may send recovery email to any existing Auth account. The admin reset page only allows verified admins to use this UI; it does not introduce a privileged browser key or a new email lookup endpoint.

Files: `src/pages/admin/reset.astro`, `src/lib/admin/password-recovery.ts`, `password-rules.ts`, `data.ts`, `auth-routing.ts`, `app.ts`, `src/styles/admin.css`.

### Settings Ali must configure (not changed by this branch)

In Supabase project `dlzmkkmnmrbvxoazzbpi` → Authentication → URL Configuration:

1. Site URL: `https://livoland.com`
2. Keep existing Redirect URLs; add these exact entries:
   - `https://livoland.com/admin/reset`
   - `https://livoland.com/admin/reset/`
   - `https://deploy-preview-*--darling-marigold-ff0def.netlify.app/admin/reset`
   - `https://deploy-preview-*--darling-marigold-ff0def.netlify.app/admin/reset/`

The preview patterns allow a future preview-specific redirect, but this implementation deliberately sends real links to production, as requested. End-to-end real-email testing therefore needs this code released on production first. Mocked preview tests do not require email or a real reset link.

Authentication → Email → Templates → Reset Password (some dashboard versions list this directly under Email Templates):

Subject: `Reset your LIVO admin password`

```html
<h2>Reset your LIVO admin password</h2>
<p>We received a request to reset your LIVO admin password.</p>
<p><a href="{{ .ConfirmationURL }}">Reset password</a></p>
<p>This link can only be used once. If it has expired, request a new link from the LIVO admin sign-in page.</p>
<p>If you didn't request this, ignore this email. Your password will not change.</p>
```

Keep the link as `{{ .ConfirmationURL }}`: Supabase verifies the one-time recovery token and forwards to the requested redirect. Do not replace it with a bare Site URL, direct `/admin/reset` link, or PKCE/token-hash callback (this page handles the default implicit recovery fragment). Keep the project's existing email delivery/SMTP configuration; working Auth email delivery is required. Under Authentication → Sign In / Providers → Email, set Minimum password length to **12** to match the UI (wording/location may vary with dashboard version). Do not disable rate limits.

References: [Supabase password reset](https://supabase.com/docs/reference/javascript/auth-resetpasswordforemail), [redirect allowlist and Netlify patterns](https://supabase.com/docs/guides/auth/redirect-urls), [email templates](https://supabase.com/docs/guides/auth/auth-email-templates).

## Migration for Claude only

`supabase/migrations/20261204235714_drop_unused_slot_availability.sql`

Full SQL:

```sql
-- Retire the unused legacy public RPC. Deliberately no CASCADE.
drop function if exists public.slot_availability(date, date);
```

No other SQL or function changes. This migration was generated locally with the CLI and was not applied. Omitting CASCADE ensures unexpected dependencies prevent the drop.

## Checks and screenshots

Tests cover final-city rejection and travel recalculation, singular counts, minimum password length/confirmation, recovery link parsing and safe return paths. Browser tests mock all Auth and booking-function calls; no real emails, updates or submissions occur. Careers tests fill fields only. Admin count tests use example data.

- `tests/live-fixes.test.ts`
- `tests/public-booking-address.browser.cjs`: existing complete address/email/review/payload tests plus Toronto blocking and final-city travel changes.
- `tests/password-recovery.browser.cjs`: desktop/phone neutral response, friendly 429, expired/used/non-admin links, fragment removal, password confirmation, non-persistent tokens, mocked successful password update.
- `tests/careers-focus.browser.cjs`: all three steps, 16 reverse-tab controls including Sun, unobscured focus, no submission.
- `tests/admin-plurals.browser.cjs`: singular CRM, request, booking-list and suggestion wording.

Screenshots and test logs are outside the repository. Desktop and 390px phone screenshots cover the blocked-city message, careers focus, recovery form/success message and singular CRM count. Recovery screenshots use mocked sessions, not a real password reset.

### Verified results

- Build: 35 HTML pages including the 404 page; all 34 normal routes returned HTTP 200 on the deployed preview.
- 107 unit tests passed.
- Booking address/review/payload regression passed at 1280px and 390px, with mocked Places responses and booking sends. Toronto cannot advance; final-city travel switches correctly.
- Password recovery, CRM/bookings count wording and all careers steps passed at 1440px and 390px against the deployed preview. Recovery Auth calls were fully mocked; admin list checks used example data.
- Axe WCAG 2.2 AA: zero violations in tested booking/recovery states and all three careers steps. No horizontal overflow in tested states. All 16 reverse-tab targets stayed uncovered, including Sun. These are browser viewport/keyboard tests, not a physical-phone software-keyboard test.
- Deployed screenshots: outside the repo in `../live-fixes-1-preview/` (recovery, careers focus and CRM); final-city screenshots in `../live-fixes-book-city-1280.png` and `../live-fixes-book-city-390.png`. Netlify's external review drawer is hidden only in the isolated careers/booking test browsers; no production UI is hidden.
- No end-to-end real reset email was requested. The production redirect means that final email delivery/password-change testing must wait until release and the Auth settings above are configured.
