# Admin New booking form fixes

- Total price has an inset dollar prefix; catalogue suggestions include dollars.
- New bookings use a dated Team-up link instead of a Crew lead dropdown. Existing lead data and booking detail displays are unchanged.
- New bookings use Morning 8:00–10:30, Midday 11:00–2:00, Afternoon 2:30–5:00. Airbnb keeps catalogue arrival windows. Availability considers team/global blocks, assigned and unassigned occupied sessions, and contiguous multi-session lengths; it is refreshed before saving. Days without a roster remain bookable for job-first planning, subject to global blocks. Existing typed-time bookings remain readable.
- Email shortcuts appear after two characters, before or after @, and hide for valid addresses. Invalid nonempty emails show “Check the email address” on blur and prevent submission; clearing is allowed. Suggestions require a tap.
- Public booking code unchanged. No SQL or function changes; no migrations to apply.
- Validation: production build, 53 Node unit tests, fixture booking creation/address tests at 1280px and 390px, session lock/full/Airbnb tests, 31-page admin regression, zero checked WCAG AA violations and no horizontal overflow. All tests use local fixtures, without live data writes.
- Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/bookings/new
