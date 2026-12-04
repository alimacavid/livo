# Admin smart search

Branch: admin-smart-search, created from main 5d6a3e8. No merge, SQL execution, schema changes or function deployment.

## Search inventory before changes

| Location | Existing control |
| --- | --- |
| Every admin header | Disabled desktop search input; disabled phone search button |
| Bookings: Upcoming / Quote requests / Past / Cancelled | Date, service and payment filters; no text search |
| Bookings: Archive | Text search, plus existing filters |
| Customers (CRM) | Name/phone text search |
| People | All / Active / Off only; no text search |
| Team-up | No page text search |
| Schedule | Service dropdown; no page text search |
| New booking: customer | Manual contact fields; no customer picker |
| New booking: service and service option | Native dropdowns |
| New booking: address | Google Places suggestions and saved-address datalist (geographic lookup, preserved) |

Email shortcuts and normal form text fields are not record-search boxes. Other settings/selectors remain their existing controls.

## Final behavior

One shared combobox component handles all admin record searches and New booking pickers. It starts after two characters with a 250 ms debounce. Matching ignores case, accents, punctuation and repeated spaces; supports substrings and small word typos; phones and booking references match normalized substrings without fuzzy numeric/reference substitutions. Matching characters are bold; typo matches highlight the matching word. At most seven suggestions plus See all results are offered initially, with arrow/Enter selection, Escape to close without clearing the query, and outside-click/Tab dismissal. Dynamic listboxes are cleaned up when their owning input is removed.

- Top bar: enabled on every signed-in admin page, including Team-up and Schedule. Customers, Bookings and People are grouped; archived bookings are last and grey, remain readable, and link to their detail page. The phone search button opens a full-width input; `/` focuses it when outside editable fields/dialogs. See all results opens /admin/search.
- Every Bookings tab now has a text search. It matches customer, phone, email, street/unit/city/postal code, service, booking ref, status and date while retaining date/service/payment filters, per-tab sorting, archive counts and filtered CSV export.
- CRM: name, phone, email and saved/booking addresses. Archived booking-derived contacts stay excluded from CRM counts as before.
- People: new name/phone/skill search, combined with All / Active / Off. Selecting a suggestion focuses/filters the person card; it does not edit or toggle the person.
- New booking: an optional Find customer picker fills name, phone, email, street, unit, city and postal code; archived booking contacts can be reused without restoring or changing their old bookings. Manual customer entry still works. Service/option pickers use the same suggestions and retain the existing service/tier IDs, price calculation, validation and session logic. Typing a new service clears any stale selected service ID until a suggestion is chosen.
- Address keeps the existing Google Places lookup, Canada/Vancouver constraints and manual fallback. This external geographic lookup is not replaced by the admin record matcher; no public booking files were changed.

## Read-only implementation / SQL

No migration is needed. Bookings/customers use the already loaded admin data. People search makes three paginated, admin-authorized GET reads (people, person_skill_tags, admin_skills), cached in memory; the People page refreshes that cache after its existing edits. Typing does not refetch bookings. Search creates no booking, team, person, archive or notification writes. No keys, permissions, policies or public APIs change.

## Files

- Shared engine / records / read adapter / component: src/lib/admin/search-model.ts, search-records.ts, search-data.ts, smart-search.ts.
- Admin wiring: src/layouts/AdminLayout.astro; src/lib/admin/app.ts, new-booking-form.ts, roster-ui.ts; src/styles/admin.css.
- All-results route: src/pages/admin/search.astro.
- Tests: tests/admin-smart-search.test.ts, admin-smart-search.browser.cjs, admin-smart-search.api.browser.cjs; Archive browser regression adapted for the new debounce/popup.

## Validation

- Production build and 91 Node tests.
- Desktop 1440px / phone 390px fixtures: each search scope, live list filtering, grouped/capped suggestions, matching highlights, phones/accents/typos/ref, keyboard/Esc/slash, See all navigation, customer autofill, service/option selection and stale ID clearing. Fixture booking/roster storage remains unchanged.
- Intercepted real Auth/REST path: no query before two characters; debounce and stale-query suppression; archived results; exactly three cached people/skills GET reads; no repeated booking fetches; no data writes or function requests.
- Axe WCAG 2.2 AA and horizontal overflow checks on each search screenshot.
- Archive/restore/CSV regression remains isolated; Escape preserves filtered CSV contents.
- Local matcher sample: 5,000 synthetic records, roughly 64–116 ms (Node on this workstation; not a phone latency guarantee).
- Screenshots use isolated fixture data and are not committed.
