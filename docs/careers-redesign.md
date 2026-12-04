# PR #41 — Careers redesign and available_from (review only)

The careers page now uses an existing LIVO crew asset, purple/lime rounded cards and the existing Montserrat heading font. Four benefits, a photo hero/scroll CTA, a three-step application, and a short FAQ replace the long form. Copy does not quote pay rates or guarantee hours or response times; paid LIVO training follows Ali's explicit wording.

The wizard retains answers between steps, validates each step, uses pressed-state button chips and Yes/No toggles, and keeps Next/Send sticky on phone. Upload cards accept tap or drop, validate the existing file types and 5 MB limits, show filename/size/check, and support removal. The shared circle cropper remains in use. Consent text, private Storage, honeypot, rate limits, idempotent retries and alert logic are preserved. Thank-you copy includes first name/reference and the review → call if matched → LIVO training sequence.

## Start date contract

`people.available_from` is nullable. Old people/applications remain null; no backfill. Right away = the Vancouver date at submission. Within 2 weeks = that date +14 calendar days. Pick a date = inclusive today through six calendar months, clamped at month end. Client and Edge validation share the date-only rules and recheck on submission. The SQL RPC also validates new supplied dates and preserves service-only grants/search_path. Legacy payloads without the new field keep their original hash shape for idempotent retries. Historical dates can remain stored and exported; the range restriction applies to new application input, not existing staff rows.

The applicant review panel shows Available from. JSON and CSV team exports include available_from; stable IDs/source/skills/photos are unchanged.

## Claude rollout (not executed)

1. Review/apply only the new migration `supabase/migrations/20261204210604_careers_available_from.sql`. No earlier migration is edited or reapplied.
2. Review/deploy `careers-apply` with its new `careers-start.ts` helper + updated `team-schema.ts`; keep verify_jwt=false. Review/deploy `admin-team-export` with the updated shared schema; keep JWT verification on. No other function needs deployment.
3. Then test a real application. Until this rollout, the already-deployed old RPC ignores the new start-date field; do not submit real applications expecting that field to persist.

No SQL was applied, no functions deployed, no merge. All tests use isolated SQL/mocks/browser fixtures; no live applicants, uploads, texts or email were created.

## Validation

Build and static routes; Node date/validation/CSV/ZIP tests; Deno mock Edge tests including invalid-start rejection and export preservation; isolated Postgres migration + RPC/RLS/lifecycle tests; desktop/phone wizard and crop regression tests, including touch pinch, matching 600px output, consent, retry idempotency and zero WCAG 2.2 AA/overflow issues. Screenshots are from the preview with fixture submissions intercepted.
