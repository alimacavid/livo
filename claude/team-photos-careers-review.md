# Team photos, careers and VORX export — Claude review

Branch `team-photos-careers`, from main `8439e5aa`. No merge, SQL application or function deployment.

## Migrations, in order
1. `supabase/migrations/20261204193002_team_photos_careers_portable.sql`
2. `supabase/migrations/20261204193639_careers_retention_schedule.sql`

Existing person/staff UUIDs remain stable. Approval keeps the applicant UUID, changes status to staff and role to Crew, stays Off, and grants no claimed skills. Real trained_on dates are needed before activation. Sources: livo_staff / careers_page / vorx. Availability: days Mon–Sun, sessions Morning/Midday/Afternoon. No availability or training dates are guessed for existing staff.

## Edge code (review before deploying)
- `supabase/functions/careers-apply/index.ts`: public application; honeypot, rate limits, required consent, file validation, idempotent private uploads and admin alerts.
- `supabase/functions/admin-careers/index.ts`: admin JWT; signed document links, approval, rejection, requested deletion.
- `supabase/functions/admin-team-export/index.ts`: admin JWT; streaming ZIP people.json + people.csv + photos, applicants opt-in. Schema team.v1; no resumes or signed URLs exported.
- `supabase/functions/careers-maintenance/index.ts`: admin JWT or server-only maintenance secret; 12-month un-hired retention, interrupted uploads/deletions, old-photo cleanup, known-failed alerts.
- Shared: `_shared/careers.ts`, `careers-files.ts`, `team-schema.ts`, `team-zip.ts`; existing `_shared/crew.ts` helpers are unchanged.

## Configuration after review
Public careers-apply needs verify_jwt=false. Maintenance also needs verify_jwt=false at the gateway to accept the Vault secret, with authorization enforced inside its handler. Admin handlers explicitly verify an admin JWT; do not expose an unguarded endpoint.

Existing server secrets: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, TWILIO_ACCOUNT_SID, TWILIO_AUTH_TOKEN, TWILIO_FROM, LIVO_ALERT_PHONE, RESEND_API_KEY, RESEND_FROM, LIVO_ALERT_EMAIL. Existing sender is reused; SMS is ASCII and <=160 characters.
New server secrets: CAREERS_RATE_SALT and CAREERS_RETENTION_SECRET, each random and >=32 characters. Vault: careers_maintenance_url (project functions/v1/careers-maintenance HTTPS URL), careers_maintenance_token (same retention secret). No keys in SQL or browser. Hourly cron safely returns while Vault configuration is missing. Extensions pg_cron, pg_net and Vault need review; isolated tests stub their providers.

Rate limits: 5/IP/hour, 2/email/day, 100 total/day. Stored quota identities are HMAC hashes, cleared after two days. Resume PDF/DOC/DOCX and optional JPEG/PNG/WebP photo: each <=5 MB, multipart <=11 MB. File signatures are validated; this is not antivirus scanning. Documents use private careers-private bucket, admin links expire after 5 minutes. Staff photos use existing private admin-people-photos bucket, 15-minute URLs.

Deletion removes files before metadata. Failed deletes keep records for retry. Staff uploads are registered for delayed cleanup before Storage writes, covering failed profile saves; cleanup waits an hour and skips photos still in use. Approval records a planned copy path first, so interrupted photo copies stay traceable. Hired people are excluded from the applicant retention purge. Ambiguous provider delivery is not resent automatically. No booking/confirmation function, price or SQL is changed live.

## Testing and preview
Node unit suite; Deno Edge tests with mocks/intercepted provider calls; isolated PGlite migrations/RLS/lifecycle checks; 1440px + 390px browser fixtures, WCAG 2.2 AA axe and overflow checks. Photos/crop/remove, applicant review/approval, ZIP contents and Today/Team-up/Schedule contacts exercised. No live writes or notifications.

Real careers submission, applicant actions, profile metadata saves and export require Claude to apply/deploy the reviewed backend. Until then the form keeps answers on an unavailable endpoint; it never pretends a real submission succeeded. Screenshots use labelled isolated example data, not live people/training dates. Existing photo example is an existing site asset.

The obsolete public/careers.html is removed: Netlify Pretty URLs otherwise selects it before careers/index.html. All site links use /careers. No redirect configuration changed.
