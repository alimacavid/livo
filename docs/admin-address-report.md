# Admin address autocomplete (Places API New)

Branch: `admin-phase2`. Push authorized; no merge, SQL application or function deployment. No actual Google key was provided or stored in the repository or Netlify.

## Behavior

The admin New booking form lazily loads Google's Maps JavaScript Places library after three characters, using the Places New AutocompleteSuggestion API. Requests restrict predictions to Canada and bias them to Greater Vancouver (a location bias, not an area restriction). A session token groups requests until selection; selected-place details request only formattedAddress/addressComponents. Predictions have keyboard navigation, Enter selection, Escape/Tab dismissal, stale-response protection, accessible listbox/combobox semantics and Google attribution.

Selecting an address fills full address, city and postal code. City and postal code remain editable. Typing a new address clears the prior city/postal values to avoid stale travel fees. If the key is empty there are no Google requests and typing works normally. Loader/API/details failures keep manual entry available. Manual entry requires a city; postal code is optional if unknown or absent from Google's data.

City and postal code are saved on bookings. The city determines the travel fee using the existing seven no-fee cities and $35 elsewhere; the new form does not infer the fee from an arbitrary address string. Saved cities are also used for Today travel badges, price reconciliation, and Schedule/Team-up areas. Newly created bookings have a saved city and do not show Check city. Historical rows without a saved city retain their existing parser/fallback behavior. Catalogue service prices and the public booking page are unchanged.

## Netlify setup when the key is ready

1. Open Netlify and select the LIVO project.
2. Open **Project configuration → Environment variables → Add a variable**.
3. Set the key/name to **PUBLIC_GOOGLE_PLACES_KEY** and paste the actual browser API key as its value.
4. Include the **Builds** scope. Use the same value for **all deploy contexts** so Deploy Previews and the admin-phase2 branch deploy both receive it.
5. Save, then rebuild/redeploy the admin-phase2 preview. Astro reads this variable during the build; changing it does not alter an already-built preview.

The value is a public browser key and will appear in browser requests/assets; it is not a server secret. Enable Maps JavaScript API and Places API (New) for the Google project. Keep the requested website restrictions for livoland.com and Netlify preview hosts. No value is hardcoded, added to an .env file, or set in netlify.toml.

References: [Netlify variable setup](https://docs.netlify.com/build/environment-variables/get-started/), [Netlify Builds scope](https://docs.netlify.com/build/configure-builds/environment-variables/), [Google Autocomplete Data API](https://developers.google.com/maps/documentation/javascript/place-autocomplete-data).

## Files changed

- `src/lib/admin/address-autocomplete.ts`
- `src/lib/admin/new-booking-form.ts`
- `src/lib/admin/new-booking.ts`
- `src/lib/admin/model.ts`
- `src/lib/admin/app.ts`
- `src/lib/admin/roster-ui.ts`
- `src/styles/admin.css`
- `supabase/migrations/20261203081225_admin_booking_address_components.sql`
- `tests/admin-address.test.ts`
- `tests/admin-address.browser.cjs`
- `tests/admin-new-booking.test.ts`
- `docs/admin-address-report.md`
- `docs/admin-phase2-report.md` (latest-update link)

## Validation and limits

- Production build passed with the variable unset; no Google key is configured.
- 14 address, booking and model unit tests passed.
- Built-site browser checks at 1280 and 390 px passed both without a key and with a temporary fixture key and intercepted Google SDK responses. They covered the threshold, Canada/bias request options, keyboard choice, details fields, city/postal filling and saving, free/paid travel cities, stale results, API failures, manual entry and Today badges.
- Changed form/dropdown: axe WCAG 2.2 AA zero violations; no horizontal overflow at either width.
- Existing People/Schedule/booking browser regressions passed at both widths; page-load sweep passed.
- Temporary fixture key was used only in the local build process; the final build was restored with the variable unset. No test key or real key was written to the repository.
- Live Google authentication/billing/referrer behavior cannot be verified until a real key is supplied in Netlify. SQL was not executed, so database runtime validation is pending the new migration.

The live-data New booking form needs the new nullable address-component columns before saving. No earlier migrations were changed or reapplied.

## New SQL (not applied)

```sql
-- REVIEW ONLY. Do not apply in this task.
begin;
alter table public.bookings add column city text check(city is null or length(city)<=120);
alter table public.bookings add column postal_code text check(postal_code is null or length(postal_code)<=20);
-- Existing admin INSERT/UPDATE/SELECT grants and RLS cover these optional fields.
-- Public bookings remain compatible: neither column is required or defaulted.
commit;
```
