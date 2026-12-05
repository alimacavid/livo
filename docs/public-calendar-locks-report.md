# Public calendar locks only

Final scope follows Ali's clarification: keep public bookings No team. Do not add team capacity, skill, roster or session-length rules in this task.

Branch: public-booking-calendar-locks, from main 4bdec8a.

## Fix

- A previously selected date no longer retains the purple selected style after all its offered sessions become unavailable. It is grey, disabled and aria-pressed=false.
- Lock availability is re-read when returning to Date or Time, and when the customer returns to the browser tab. Cached choices are disabled while the refreshed result is pending, including after a retry failure.
- Locked sessions continue to show only Unavailable and cannot be selected. Private notes/counts/reasons are not displayed.
- Returning to the Date picker shows the selected date's month. Customer answers are retained through locks and unlocks.

No RPC, Edge function, SQL, capacity, skill, team, price, address or email logic was changed. The empty untracked B3 migration generated before the scope clarification was removed; no migration is part of this PR and no SQL was applied.

## Files

- src/pages/book.astro: selected/disabled calendar states and fresh lock checks.
- tests/public-calendar-locks.browser.cjs: isolated desktop/phone regressions.
- This report.

## Validation

Astro production build passes. New browser tests at 1280 and 390 cover a partial lock, whole-day lock added after selection, grey disabled selected day, blocked stale-cache selection during a delayed read, fresh unlock on tab focus, retained customer answers and private response field suppression. Both have zero axe WCAG 2.2 AA violations and no horizontal overflow. All backend requests are intercepted; zero live writes.

Existing public RPC failure/retry/server-conflict recovery and admin fixture lock/public unavailable/unlock tests also pass. No live booking was submitted and no production locks were changed.
