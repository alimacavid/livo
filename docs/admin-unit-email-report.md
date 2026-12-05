# Admin booking Unit / Suite and email helpers

Branch: `admin-phase2`. No merge. No SQL applied or Edge Functions deployed. No live customer/booking/person data was changed.

Unit / Suite is optional, beside Address, with a 20-character limit checked in the form, payload validation and new database column constraint. Google address components now populate subpremise into Unit / Suite and street_number + route into Address; city and postal code stay separate. Google-provided units are cleared when their street is edited; manually entered units are retained. A unit entered manually is not erased by a Google result without a subpremise. Overlong provider units are surfaced for editing rather than silently truncated.

Shared address formatting produces Unit 1205 – 2789 Shaughnessy St, Port Coquitlam and preserves historical full addresses without duplicating the city. Booking detail, customer request-address history, local crew-text preview and crew message source use it. City-only summary/area labels retain their existing compact layout. Crew function source/query includes unit and city for future deployment; no functions were deployed or texts sent.

Email typing after @ offers gmail.com, hotmail.com, outlook.com, yahoo.com, icloud.com, shaw.ca and telus.net buttons. Buttons preserve the local part and complete the domain. Blur checks a bounded list of common provider typos (including gmial/gmal/gamil, hotmial, yahooo and outlok) and offers Did you mean …? with a one-tap fix. No email changes without a tap. Custom domains are retained.

The new column migration is review-only for Claude. Blank units are omitted from insert payloads for compatibility with the old schema; saving non-empty units requires this migration first. The existing Google service-access denial is outside this change; provider behavior was tested with intercepted SDK responses without exposing or changing the real key.

## Validation

- Production build passed (32 pages).
- 39 model, booking, unit/email, address, roster, training and routing unit tests passed, including crew message formatting.
- Built-site tests at 1280 and 390 px passed for all seven shortcuts, advisory typo checks/fixes, unit persistence, booking detail/customer history formatting, manual entry and travel fees.
- Mocked Google New tests at both widths passed for subpremise/street extraction, country/bias, keyboard selection, stale results and provider failure.
- Changed forms/dropdown: zero axe WCAG 2.2 AA violations and no horizontal overflow.
- Fixture tests use isolated browser storage; external requests were blocked or mocked. No live bookings were created.
- SQL was not executed. No functions were deployed. User/Claude reviews and applies the unit migration separately.

## Files changed

- `src/lib/admin/email-shortcuts.ts`
- `src/lib/admin/address-autocomplete.ts`
- `src/lib/admin/new-booking-form.ts`
- `src/lib/admin/new-booking.ts`
- `src/lib/admin/model.ts`
- `src/lib/admin/app.ts`
- `src/lib/admin/phase2.ts`
- `src/styles/admin.css`
- `supabase/functions/_shared/address.ts`
- `supabase/functions/_shared/crew-message.ts`
- `supabase/functions/crew-next-day/index.ts`
- `supabase/migrations/20261204062520_admin_booking_unit.sql`
- `tests/admin-unit-email.test.ts`
- `tests/admin-unit-email.browser.cjs`
- `tests/admin-address.test.ts`
- `tests/admin-address.browser.cjs`
- `tests/admin-new-booking.test.ts`
- `docs/admin-unit-email-report.md`
- `docs/admin-phase2-report.md` (latest-update link)

Public booking, navigation/sidebar, service catalogue and existing migrations are unchanged.

Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/bookings/new

## New SQL (not applied)

```sql
-- REVIEW ONLY. Claude reviews/applies; do not apply in this task.
begin;
alter table public.bookings add column unit text check(unit is null or char_length(unit)<=20);
-- Optional column; existing admin grants/RLS and public inserts remain compatible.
commit;
```
