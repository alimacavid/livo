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
@@ -8,6 +8,7 @@
 //          LIVO_ALERT_PHONE, LIVO_ALERT_EMAIL (where new-job alerts go)
 //          SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY (auto-injected)
 
+import { formatAddress } from "../_shared/address.ts";
 import { createClient } from "https://esm.sh/@supabase/supabase-js@2";
 
 const cors = {
@@ -24,7 +25,7 @@ interface Item { svcName: string; group: string; size: string; freq: string; pri
 interface Payload {
   kind?: "booking" | "quote"; segment?: "residential" | "commercial";
   name: string; email: string; phone: string; business?: string; propertyNickname?: string;
-  address?: string; access?: string; date: string; time: string;
+  address?: string; city?: string; postal_code?: string; unit?: string; access?: string; date: string; time: string;
   div?: string; sub?: string; tier?: string; service?: string;
   items: Item[]; total: number; firstTime: boolean;
   description?: string; notes?: string;
@@ -32,6 +33,7 @@ interface Payload {
   home?: { tier: string; fullBathrooms: number; halfBathrooms: number; city?: string };
   prep?: string[]; estimate?: number | null; location?: string;
 }
+const addressOf = (p: Payload) => formatAddress({ address: clip(p.address, 300), city: clip(p.city, 120), unit: clip(p.unit, 20) });
 // Optional structured home details, saved only with the customer's home.
 const homeOf = (p: Payload) => {
   const h = p.home;
@@ -63,7 +65,7 @@ function customerSms(kind: string, ref: string, when: string, p: Payload) {
 function alertSms(kind: string, ref: string, when: string, p: Payload, _photoCount: number) {
   const plain = (value: string) => value.replace(/[–—]/g, "-").replace(/\s*·\s*/g, ", ").replace(/[‘’]/g, "'").replace(/\s+/g, " ").trim();
   const part = (value: string, limit: number) => plain(value).slice(0, limit).replace(/[.,\s]+$/, "");
-  const city = part(p.home?.city || (p.address?.includes(",") ? p.address.split(",").pop()! : ""), 25);
+  const city = part(p.city || p.home?.city || (p.address?.includes(",") ? p.address.split(",").pop()! : ""), 25);
   const name = part(p.name, 32);
   const dateTime = kind === "booking" ? part(when.replace(/^([A-Za-z]{3}),\s*/, "$1 "), 36) : "";
   const prefix = `LIVO: New ${kind === "quote" ? "quote request" : "booking"} #${ref}.`;
@@ -86,6 +88,7 @@ Deno.serve(async (req) => {
     const body = (await req.json()) as Payload;
     if (!body?.name || !body?.email || !/^\+1\d{10}$/.test(body?.phone ?? "")) return json({ error: "Missing name, email, or phone." }, 400);
     if (!Array.isArray(body.items) || body.items.length === 0 || body.items.length > 20) return json({ error: "No services in order." }, 400);
+    if (body.unit != null && (typeof body.unit !== "string" || body.unit.trim().length > 20)) return json({ error: "Unit / Suite must be 20 characters or fewer." }, 400);
     const kind = body.kind === "quote" ? "quote" : "booking";
     const segment = body.segment === "commercial" ? "commercial" : "residential";
     const photos = (body.photos ?? []).filter((p) => /^incoming\/\d{4}-\d{2}-\d{2}\/[a-f0-9]{8,64}\.jpg$/.test(p)).slice(0, 10);
@@ -121,7 +124,7 @@ Deno.serve(async (req) => {
         await db.from("customers").update({ name: clip(body.name, 120), email: clip(body.email, 200), company: clip(body.business, 120) || undefined, updated_at: new Date().toISOString() }).eq("id", customerId);
       }
       if (customerId) {
-        const addr = clip(body.address, 300);
+        const addr = clip(addressOf(body), 300);
         const { data: own } = body.placeId ? await db.from("places").select("id").eq("id", body.placeId).eq("customer_id", customerId).maybeSingle() : { data: null };
         const { data: same } = own ? { data: own } : await db.from("places").select("id").eq("customer_id", customerId).ilike("address", addr).maybeSingle();
         if (same) { placeId = same.id; if (authenticatedCustomerId && (body.access || homeOf(body) || body.propertyNickname)) await db.from("places").update({ ...(body.propertyNickname ? { label: clip(body.propertyNickname, 60) } : {}), ...(body.access ? { access_notes: clip(body.access, 300) } : {}), ...(homeOf(body) ? { home_details: homeOf(body) } : {}) }).eq("id", placeId).eq("customer_id", customerId); }
@@ -139,7 +142,7 @@ Deno.serve(async (req) => {
       kind, segment, division: clip(body.div, 60), sub_service: clip(body.sub, 80), tier: clip(body.tier, 40),
       customer_name: clip(body.name, 120), customer_email: clip(body.email, 200), customer_phone: body.phone,
       business_name: clip(body.business, 120) || null,
-      address: clip(body.address, 300) || null, access_notes: clip(body.access, 300) || null,
+      address: clip(body.address, 300) || null, unit: clip(body.unit, 20) || null, city: clip(body.city, 120) || null, postal_code: clip(body.postal_code, 20).toUpperCase() || null, access_notes: clip(body.access, 300) || null,
       visit_date: body.date, visit_time: clip(body.time, 40),
       items: body.items, total: kind === "quote" ? 0 : Math.max(0, Math.round(body.total)),
       first_time_discount: kind === "booking" && !!body.firstTime,
@@ -216,7 +219,7 @@ const emailLine = (label: string, value?: string) => value ? `<tr><th scope="row
 
 function requestDetails(kind: string, when: string, p: Payload) {
   return `<table style="width:100%;border-collapse:collapse;font-size:14px;margin:12px 0">
-    ${emailLine("Service", serviceOf(p))}${emailLine(kind === "quote" ? "Preferred date" : "Date", when)}${emailLine("Address", clip(p.address, 300) || "Not provided")}${emailLine("Access notes", clip(p.access, 300))}${emailLine("Location", locationOf(p))}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}
+    ${emailLine("Service", serviceOf(p))}${emailLine(kind === "quote" ? "Preferred date" : "Date", when)}${emailLine("Address", addressOf(p) || "Not provided")}${emailLine("Access notes", clip(p.access, 300))}${emailLine("Location", locationOf(p))}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}
   </table>`;
 }
 
@@ -251,6 +254,6 @@ function customerHtml(kind: string, ref: string, when: string, p: Payload) {
 function alertHtml(kind: string, ref: string, when: string, p: Payload, links: string[]) {
   const estimate = estimateOf(p);
   return frame(`New ${esc(kind)} #${esc(ref)}`, `${esc(p.segment ?? "")} · ${esc(serviceOf(p))}`, `
-    <table style="font-size:14px">${emailLine("Name", p.name)}${emailLine("Business", p.business)}${emailLine("Phone", p.phone)}${emailLine("Email", p.email)}${emailLine("Address", p.address)}${emailLine("Access", p.access)}${emailLine("Location", locationOf(p))}${emailLine("When", when)}${emailLine("Size / quote", p.items[0].size)}${emailLine("How often", p.items[0].freq)}${kind === "booking" ? emailLine("Total", money(p.total)) : ""}${kind === "quote" && estimate != null ? emailLine("Rough price", `from ${estimateText(p, estimate)} (final price confirmed on site)`) : ""}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}${emailLine("Description", p.description)}${emailLine("Notes", p.notes)}</table>
+    <table style="font-size:14px">${emailLine("Name", p.name)}${emailLine("Business", p.business)}${emailLine("Phone", p.phone)}${emailLine("Email", p.email)}${emailLine("Address", addressOf(p))}${emailLine("Access", p.access)}${emailLine("Location", locationOf(p))}${emailLine("When", when)}${emailLine("Size / quote", p.items[0].size)}${emailLine("How often", p.items[0].freq)}${kind === "booking" ? emailLine("Total", money(p.total)) : ""}${kind === "quote" && estimate != null ? emailLine("Rough price", `from ${estimateText(p, estimate)} (final price confirmed on site)`) : ""}${emailLine("Photos sent", String(Array.isArray(p.photos) ? p.photos.length : 0))}${emailLine("Description", p.description)}${emailLine("Notes", p.notes)}</table>
     ${links.length ? `<p style="margin-top:16px;font-weight:700">Photos (links work for 7 days)</p>${links.map((u, i) => `<a href="${esc(u)}" style="display:inline-block;margin:0 8px 8px 0">Photo ${i + 1}</a>`).join("")}` : ""}`);
 }
```

## Verification

- Astro production build passes; all built HTML pages load.
- 73 Node unit tests and 9 isolated mocked Deno Edge tests pass.
- New `tests/public-booking-address.browser.cjs` runs the actual built public bundle with every API/provider request intercepted: desktop 1280 and phone 390, mocked Google New suggestions, manual entry with missing key and Google failure, country/bias/keyboard selection, unit length, editable city/postal, fee update and fee payload, email buttons/typo/validation, review and outgoing structured payload. Mock submits never reach Supabase or send messages.
- New `tests/public-booking-address.edge.test.ts` captures the function's database insert and both email bodies, verifies unit/city/postal persistence, validates overlength unit rejection and old payload compatibility, and checks customer/LIVO SMS lengths <=160 even for a long service name. No real database or provider requests occur.
- B1 public availability/conflict-recovery browser test still passes.
- Desktop/phone address, suggestions, email shortcuts and Review have zero axe WCAG 2.2 AA violations and no horizontal overflow.
- Screenshots are outside the repository and use fixture data; they are not committed.

## Deployment boundary

No merge, SQL application, function deployment, or live booking/person writes. Claude reviews the exact function diff and controls its deployment. Real Google preview acceptance depends on the website restriction entry above; mocked tests verify the full component independently of key restrictions.
