# Team-up board and booking edit

## Booking edit
Edit now has a required Service for scheduling selector. Known legacy service metadata preselects the matching service; ambiguous metadata requires an explicit choice. Save validates the selected catalogue ID and persists admin_service_id. Past dates are blocked against America/Vancouver today, including a second check after the admin guard before the update. Existing typed times remain readable; existing price/items are not rewritten by the scheduling service selector.

The reported live booking was not accessed or modified. No live test data writes occurred.

## Auto team-up
Top-level Auto team-up acts on the selected date. It reuses qualified dated teams with free consecutive sessions and proposes new teams using active people not already rostered that day. Required service coverage, Driver and active Lead rules are hard requirements; recommended crew size is a warning. Existing assigned/completed/cancelled jobs are not reassigned. Jobs without a session receive a suggested free start; long jobs require consecutive sessions.

Preview groups proposed jobs by team and shows people, Lead, vehicle/equipment guidance, shortages and unresolved jobs. Cancel/Close write nothing. Apply rechecks the plan against freshly loaded data and uses the existing assignment/team RPCs. Empty days show a disabled button and “No jobs to team up.”

Apply uses existing per-job transactions, not a new batch transaction. If a later assignment fails, the panel reports how many earlier assignments saved and requires a reload before continuing; it does not silently undo saved work. No new SQL is required.

## Day and week
Team-up Day shows Morning 8:00–10:30, Midday 11:00–2:00 and Afternoon 2:30–5:00, with job customer/service/address including unit/city/price/team. Multi-session jobs appear in each occupied session. Needs-time/old-window jobs remain above the sessions. Sessions blocked globally or for every dated team show grey “Locked”; existing jobs remain visible. Session columns stack on phones.

Team-up and Schedule Week use a seven-day table, rows=days and columns=the three sessions. Cells show jobs, Open or Locked and link to that day in Team-up. Week is available on phones; date arrows move by seven days in Week view.

## Files
- src/lib/admin/app.ts
- src/lib/admin/data.ts
- src/lib/admin/booking-edit.ts
- src/lib/admin/auto-day-plan.ts
- src/lib/admin/roster-ui.ts
- src/styles/admin.css
- tests/admin-day-plan-edit.test.ts
- tests/admin-team-board.browser.cjs
- tests/admin-phase2.browser.cjs

## Validation
Production build passed. 59 Node unit tests passed. The broad admin regression loads 31 generated pages and exercises People, team moves, scheduling/blocks/lengths/lunch, booking controls and both Week tables. Targeted 1440px and 390px fixture tests verify preview Cancel makes no writes, Apply creates/reuses one team for two jobs, crew warnings remain advisory, empty-day button state, edit service ID repair and past-date rejection. Zero checked WCAG AA violations and no horizontal overflow. All mutations were local fixtures only.

Screenshots (outside Git): ../teamup-day-1440.png, ../teamup-day-390.png, ../teamup-auto-preview-1440.png, ../teamup-auto-preview-390.png, ../teamup-week-1440.png, ../teamup-week-390.png, ../schedule-week-1440.png, ../schedule-week-390.png.

No SQL, function deployment or merge.
Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/team-up
