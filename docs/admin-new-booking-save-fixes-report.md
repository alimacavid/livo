# New booking date and service identity fixes

Cause: date validation only checked calendar validity, so a date chosen/defaulted before Vancouver midnight could still be saved after midnight. The payload builder also omitted admin_service_id; database inference did not fill that column.

Fix:
- Form defaults to today's America/Vancouver date on opening, retains valid future date links and replaces past/invalid linked dates with today.
- Date minimum uses Vancouver today. Past dates show “Choose today or a later date (Vancouver time).”
- Date is checked on Save, again in payload construction after availability loads, and immediately before insertion after the admin guard.
- admin_service_id always comes from the selected catalogue service, after validating its service option. Both payload construction and insert reject missing IDs.
- session_length is explicitly sent from refreshed service settings (default 1); existing database validation remains authoritative.
- Verified items/base/add-ons/travel/adjustment reconciliation, total, unit, city, postal code, service option, date/window, customer/lead references and notes remain preserved.

No SQL or function changes. No existing bookings read, edited or deleted; no live test writes.

Files: src/lib/admin/new-booking.ts; src/lib/admin/new-booking-form.ts; src/lib/admin/data.ts; tests/admin-new-booking.test.ts; tests/admin-booking-midnight.browser.cjs.

Validation: production build; 55 Node unit tests; a browser fixture kept open across simulated Vancouver midnight rejects the stale date without inserting, then saves a corrected date with a non-null service ID, 2-session service setting and complete address/items/travel payload. Desktop/390px polish regression saves an edited-price fixture; no overflow or checked WCAG AA violations.

Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/bookings/new
