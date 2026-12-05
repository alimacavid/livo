# New booking polish

- Equal desktop cards with small person/calendar icons, Contact/Address and Service/Price/Schedule/Notes section dividers, medium-weight labels and purple focus rings.
- Booking order: service, option, add-ons, highlighted editable total/breakdown, date, sessions, notes, Team-up link.
- Total summary and sticky Save bar share the existing entered price; Edit price reveals the existing whole-dollar field. The breakdown describes existing base/add-on/travel amounts and any admin adjustment. Existing pricing/payload/availability rules are unchanged.
- Unit has an inset # and the shared address formatter displays #1205 – street, city. Values remain stored separately and unchanged. The shared formatter is also used by crew text source; no Edge Functions were deployed.
- Save bar remains above phone navigation. Customer stays first on phones.
- No SQL, database writes, function deployments or merge.

Files: src/lib/admin/new-booking-form.ts; src/styles/admin.css; supabase/functions/_shared/address.ts; tests/admin-unit-email.test.ts; tests/admin-unit-email.browser.cjs; tests/admin-address.browser.cjs; tests/admin-booking-polish.browser.cjs.

Checks: production build; 53 Node unit tests; fixture-only desktop/phone price editing and saved-total persistence; $165 base + $40 add-ons = $205 display; manual address/unit/travel regressions; locked/full session and Airbnb checks; equal desktop card dimensions; 390px no overflow; zero checked WCAG AA violations. No live data writes.

Screenshots outside Git: ../new-booking-polish-desktop.png; ../new-booking-polish-phone.png.
Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/bookings/new
