# PR #41 — hourly pay, optional photo and worker availability

Branch team-photos-careers. No SQL applied, functions deployed or merge in this step.

Careers shows the approved $22–$30 per hour, based on experience range in the hero badge, Hourly pay benefit card and above the form. Copy says Hourly position / Paid hourly. It does not state a minimum-wage or legal-compliance conclusion. Paid LIVO training and the existing hero image remain.

Photo label: Photo (optional) — not required to apply. The circle crop, 5 MB cap, required resume, consent, private storage and spam protection remain. Tests cover successful submission without a photo.

Vehicle and driver's licence start with neither option selected. Each requires an explicit Yes or No; a chosen No remains a real boolean false. Selected buttons stay solid purple. This changes the Careers application questions; existing People profiles keep their saved boolean values.

## Worker availability, not customer booking sessions

- Morning: 6 am–12 pm
- Afternoon: 12–5 pm
- Evening: 5–10 pm
- Overnight: 10 pm–6 am (crosses midnight)

Any time selects all four. Careers step 2, People edit and applicant review show the worker hours and the evening/overnight kitchen, restaurant and office hint. Existing availability.sessions storage keys and stable person IDs stay unchanged. Customer booking sessions/windows, schedule capacity, lunch and locks are untouched. Worker availability remains profile information; this task adds no automatic job-assignment restrictions.

The JSON ZIP includes worker_shift_hours metadata alongside people, so VORX can distinguish these hours from customer sessions. JSON/CSV people retain availability.days and availability.sessions with the new shift labels. Legacy Midday is displayed/exported as Afternoon and deduplicated while awaiting the reviewed SQL conversion. Reads never write the database.

## Claude rollout, after review

1. Apply only new migration supabase/migrations/20261204222443_worker_availability_shifts.sql. It converts existing people Midday to Afternoon, preserves days/order, collapses duplicate Afternoon, and replaces team_availability_shape with the four worker shifts. Deferred guards run immediately inside that transaction so they remain enforced while the CHECK is replaced. No booking tables/functions are changed.
2. Redeploy careers-apply with JWT verification off. Its entrypoint is unchanged; the reviewed change is in imported _shared/team-schema.ts (four worker shifts, validation, explicit boolean error).
3. Redeploy admin-team-export with JWT verification on, including the changed shared schema/helpers and worker-hour metadata. Nothing else needs redeploying.
4. Test real saves only after that rollout. The currently deployed v2 Careers validator/old DB CHECK will reject new Evening/Overnight values until Claude applies/deploys this change. No new backend was deployed by Codex.

## Verification

Isolated Postgres tests cover existing Midday + Afternoon conversion, order/day preservation, all four shifts, invalid Midday/extra keys rejection, existing RLS/training/lifecycle guards. Node tests assert worker shifts and customer booking sessions remain distinct. Mock Edge tests cover Evening/Overnight, unanswered booleans, explicit No, optional photo and VORX data. Browser fixtures cover pay, default outlines, required choices, Any time, all four shifts, legacy People/applicant views, crop and photo-free application. All requests are intercepted; no real applicant or person data changed.
