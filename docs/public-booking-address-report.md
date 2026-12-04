# Step B2: public booking address and email

Branch: `public-booking-address`, from main `3d03efb`.
Preview: https://deploy-preview-37--darling-marigold-ff0def.netlify.app/book
PR: https://github.com/alimacavid/livo/pull/37 (draft; no merge).

## Google key setup

Use the existing Netlify `PUBLIC_GOOGLE_PLACES_KEY` environment variable. No key is stored in the repository. Claude should allow `https://deploy-preview-37--darling-marigold-ff0def.netlify.app/*` in the key's website restrictions. The preview reads Netlify's build-time value. Without a key, with a restricted key, or if Google fails, normal address/city/postal entry remains available.

## Changes

- `src/pages/book.astro` reuses the exact admin `attachAddressAutocomplete` and `attachEmailShortcuts` components. Address suggestions start after 3 characters, are limited to Canada, biased to Greater Vancouver, and support arrow keys/Enter. Selected street, unit, city and postal code are separate editable fields.
- Unit / Suite is optional, has a visible # prefix, and a 20-character limit. Google subpremise fills it. Review displays `#1205 – 2789 Shaughnessy St, Port Coquitlam` using the existing shared formatter, which admin already uses.
- The early City step stays. The final Address step includes editable City/Postal code. City updates the existing travel fee immediately; trimmed/case-insensitive no-fee city matching supports manual typing. No catalogue prices, fee amounts, discount rules or service/session choices changed.
- Seven email domain buttons appear after two characters, disappear for a valid email, and preserve the local part. Typo suggestions appear on blur and require a tap. Invalid email disables Continue and displays the shared validation message on blur.
- New address inputs and shortcut/suggestion targets are at least 44px high, including compact layouts. The existing public design remains.
- `src/lib/api.ts` accepts separate address/unit/city/postal payload fields. Browser-only test account addresses use the shared formatter. Saved address selection separates a stored #unit prefix so units are not duplicated on subsequent bookings.

## Exact function change for Claude

The base is the downloaded live v13 function, committed in main by PR #36. The diff below is the complete change to that function. Review and deploy `send-booking-confirmation` with its existing shared `address.ts` dependency before this public frontend is released. No function was deployed in this task.

It accepts optional unit/city/postal_code, rejects a unit longer than 20 characters, stores them in existing bookings columns, formats both customer and LIVO alert emails with the unit, and preserves formatted units in saved-place addresses. Existing clients that send a complete address without these fields still work. The short SMS helpers and 160-character budgets remain; the LIVO SMS city source now prefers the separate city field.

No migration is needed; existing columns are used. No SQL was applied.

```diff
diff --git a/supabase/functions/send-booking-confirmation/index.ts b/supabase/functions/send-booking-confirmation/index.ts
index 0d532bf..aacc60d 100644
--- a/supabase/functions/send-booking-confirmation/index.ts
+++ b/supabase/functions/send-booking-confirmation/index.ts
@@ -10,0 +11 @@
+import { formatAddress } from "../_shared/address.ts";
@@ -27 +28 @@ interface Payload {
-  address?: string; access?: string; date: string; time: string;
+  address?: string; city?: string; postal_code?: string; unit?: string; access?: string; date: string; time: string;
@@ -34,0 +36 @@ interface Payload {
+const addressOf = (p: Payload) => formatAddress({ address: clip(p.address, 300), city: clip(p.city, 120), unit: clip(p.unit, 20) });
@@ -66 +68 @@ function alertSms(kind: string, ref: string, when: string, p: Payload, _photoCou
-  const city = part(p.home?.city || (p.address?.includes(",") ? p.address.split(",").pop()! : ""), 25);
+  const city = part(p.city || p.home?.city || (p.address?.includes(",") ? p.address.split(",").pop()! : ""), 25);
@@ -88,0 +91 @@ Deno.serve(async (req) => {
+    if (body.unit != null && (typeof body.unit !== "string" || body.unit.trim().length > 20)) return json({ error: "Unit / Suite must be 20 characters or fewer." }, 400);
@@ -124 +127 @@ Deno.serve(async (req) => {
-        const addr = clip(body.address, 300);
+        const addr = clip(addressOf(body), 300);
@@ -142 +145 @@ Deno.serve(async (req) => {
-      address: clip(body.address, 300) || null, access_notes: clip(body.access, 300) || null,
+      address: clip(body.address, 300) || null, unit: clip(body.unit, 20) || null, city: clip(body.city, 120) || null, postal_code: clip(body.postal_code, 20).toUpperCase() || null, access_notes: clip(body.access, 300) || null,
@@ -219 +222 @@ function requestDetails(kind: string, when: string, p: Payload) {
-    ${emailLine("Service", serviceOf(p))}${emailLine(kind === "quote" ? "Preferred date" : "Date", when)}${emailLine("Address", clip(p.address, 300) || "Not provided")}${emailLine("Access notes", clip(p.access, 300))}${emailLine("Location", locationOf(p))}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}
+    ${emailLine("Service", serviceOf(p))}${emailLine(kind === "quote" ? "Preferred date" : "Date", when)}${emailLine("Address", addressOf(p) || "Not provided")}${emailLine("Access notes", clip(p.access, 300))}${emailLine("Location", locationOf(p))}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}
@@ -254 +257 @@ function alertHtml(kind: string, ref: string, when: string, p: Payload, links: s
-    <table style="font-size:14px">${emailLine("Name", p.name)}${emailLine("Business", p.business)}${emailLine("Phone", p.phone)}${emailLine("Email", p.email)}${emailLine("Address", p.address)}${emailLine("Access", p.access)}${emailLine("Location", locationOf(p))}${emailLine("When", when)}${emailLine("Size / quote", p.items[0].size)}${emailLine("How often", p.items[0].freq)}${kind === "booking" ? emailLine("Total", money(p.total)) : ""}${kind === "quote" && estimate != null ? emailLine("Rough price", `from ${estimateText(p, estimate)} (final price confirmed on site)`) : ""}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}${emailLine("Description", p.description)}${emailLine("Notes", p.notes)}</table>
+    <table style="font-size:14px">${emailLine("Name", p.name)}${emailLine("Business", p.business)}${emailLine("Phone", p.phone)}${emailLine("Email", p.email)}${emailLine("Address", addressOf(p))}${emailLine("Access", p.access)}${emailLine("Location", locationOf(p))}${emailLine("When", when)}${emailLine("Size / quote", p.items[0].size)}${emailLine("How often", p.items[0].freq)}${kind === "booking" ? emailLine("Total", money(p.total)) : ""}${kind === "quote" && estimate != null ? emailLine("Rough price", `from ${estimateText(p, estimate)} (final price confirmed on site)`) : ""}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}${emailLine("Description", p.description)}${emailLine("Notes", p.notes)}</table>
```

## Verification

- Astro production build passes; all built HTML pages load.
- 73 Node unit tests and 9 isolated mocked Deno Edge tests pass.
- New `tests/public-booking-address.browser.cjs` runs the actual built public bundle with every API/provider request intercepted: desktop 1280 and phone 390, mocked Google New suggestions, manual entry with missing key and Google failure, country/bias/keyboard selection, unit length, editable city/postal, fee update and fee payload, email buttons/typo/validation, review and outgoing structured payload. Mock submits never reach Supabase or send messages.
- New `tests/public-booking-address.edge.test.ts` captures the function's database insert and both email bodies, verifies unit/city/postal persistence, validates overlength unit rejection and old payload compatibility, and checks customer/LIVO SMS lengths <=160 even for a long service name. No real database or provider requests occur.
- B1 public availability/conflict-recovery browser test still passes.
- Desktop/phone address, suggestions, email shortcuts and Review have zero axe WCAG 2.2 AA violations and no horizontal overflow.
- The deployed preview bundle also passed the mocked desktop/phone end-to-end test, including structured payloads; screenshots below the user report use fixture data from that deployed bundle.
- Screenshots are outside the repository and use fixture data; they are not committed.

## Deployment boundary

No merge, SQL application, function deployment, or live booking/person writes. Claude reviews the exact function diff and controls its deployment. Real Google preview acceptance was verified on 2026-12-04: five suggestions appeared for 2789 Shaughnessy, and keyboard selection filled street 2789 Shaughnessy St, city Port Coquitlam and postal V3C 0C3 into separate editable fields. The current key accepts this preview host. No booking was submitted. Mocked tests additionally cover Google subpremise/unit autofill and failure cases.
