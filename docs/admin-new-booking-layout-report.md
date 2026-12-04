# New booking layout

Customer and Booking now use equal-width, equal-height desktop cards with the same padding and standard 46px input/select heights. Customer comes first on phones. Address/unit and city/postal stay paired. Booking fields follow the requested order, with compact desktop rows for service/option, date/sessions, and price/notes. A full-width status bar has Save booking on the right.

Date is disabled before service selection. Sessions remain disabled without a date and retain locked/full reasons. Pricing, email shortcuts/validation, availability, payloads and existing data behavior are unchanged. Public booking, sidebar, SQL and functions are unchanged.

Files:
- src/lib/admin/new-booking-form.ts
- src/styles/admin.css
- tests/admin-booking-layout.browser.cjs
- tests/admin-unit-email.browser.cjs (button label)
- tests/admin-address.browser.cjs (button label)

Checks: production build; fixture-only layout and accessibility at 1440px/390px (equal desktop cards, phone ordering, no horizontal overflow, zero WCAG AA violations); service/date gating; session locking/capacity and Airbnb windows; email/unit fixture booking saves at 1280px/390px; manual address/travel regression. No live writes.

Screenshots are local and not committed:
- ../new-booking-layout-desktop.png
- ../new-booking-layout-phone.png

No SQL needed. Preview: https://deploy-preview-33--darling-marigold-ff0def.netlify.app/admin/bookings/new
