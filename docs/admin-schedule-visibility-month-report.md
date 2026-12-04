# Schedule visibility, Month view and deployment verification

## Initial deployment checks (command line)
- git log -1 --oneline admin-phase2: 8e0c33f.
- git status: clean.
- git ls-remote confirmed origin/admin-phase2 = 8e0c33fc9ca04134161fd62f3cb8b724cf01b0e6.
- gh pr view 33 -R alimacavid/livo --json headRefOid,headRefName returned that same SHA and admin-phase2.
- gh pr checks 33 -R alimacavid/livo reported Netlify deploy-preview pass.
- Deploy record: https://app.netlify.com/projects/darling-marigold-ff0def/deploys/6b126ed9f77c67d95dba452d
- Direct HTTP GET of the preview returned 200 and its referenced JavaScript contained auto-day-team, day-session-columns, week-board and data-teamup-view. No browser or authenticated session was used. This confirms the features were in the deployed asset; it does not establish what caused the user's earlier display.

## Changes
Missing/unknown admin_service_id now produces a red “Service missing – edit booking” link, even when legacy metadata can infer a service name. Those records remain visible under every service filter. Recognised saved windows (e.g. Midday) can be displayed when session is null, without changing saved data or capacity/assignment rules. Day queues include jobs assigned to off-roster teams; unscheduled/legacy records stay visible in Week. Historical overlapping jobs get a review area rather than being skipped.

Team-up shows coloured service cards and a dedicated right sidebar containing Not in a team, beside the main day/week board and team cards. The sidebar stacks below the main content on phones.

Schedule Week has visible Previous week / Next week / This week controls. Month has previous/next/this-month controls and a calendar showing Morning/Midday/Afternoon booked counts, Locked or Open. Clicking a date switches to Day view. Month uses a readable two-column day-card layout on phones.

No existing booking was read or changed. The unit fixture using the reported ID prefix is synthetic.

## Files
- src/lib/admin/board-display.ts
- src/lib/admin/roster-ui.ts
- src/styles/admin.css
- tests/admin-board-display.test.ts

## Validation
Production build and 62 Node unit tests pass. Added cases cover a null-service, null-session Midday booking, visibility through unrelated service filters, invalid historical spans, and month/year navigation. Browser/UI automation was not used, as requested; no new visual or axe verification is claimed for this update.

No SQL, database writes, function deployment or merge.
Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/schedule
