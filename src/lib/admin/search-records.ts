import {
  bookingServiceName,
  customerRows,
  formatAddress,
  phone,
  type Booking,
  type Data,
} from "./model.ts";
import type { SearchItem } from "./search-model.ts";
const dateFormatter = new Intl.DateTimeFormat("en-CA", {
  dateStyle: "long",
  timeZone: "America/Vancouver",
});
const bookingCache = new WeakMap<Booking, { key: string; item: SearchItem }>();
export function bookingSearchItem(b: Booking): SearchItem {
  const key = JSON.stringify([
    b.id,
    b.customer_name,
    b.customer_phone,
    b.customer_email,
    b.address,
    b.unit,
    b.city,
    b.postal_code,
    b.visit_date,
    b.visit_time,
    b.status,
    b.admin_service_id,
    b.items,
    b.archived_at,
  ]);
  const cached = bookingCache.get(b);
  if (cached?.key === key) return cached.item;
  const service = bookingServiceName(b),
    ref = "#" + b.id.slice(0, 8).toUpperCase();
  let date = b.visit_date;
  try {
    date += " " + dateFormatter.format(new Date(b.visit_date + "T12:00Z"));
  } catch {}
  const item: SearchItem = {
    id: b.id,
    label: `${b.customer_name} · ${service}`,
    detail: `${ref} · ${b.visit_date} · ${formatAddress(b) || "No address"}`,
    fields: [
      b.id,
      b.customer_phone,
      b.customer_email,
      b.unit || "",
      b.city || "",
      b.postal_code || "",
      date,
      b.visit_time,
      b.status,
      b.admin_service_id || "",
    ],
    group: "Bookings",
    archived: !!b.archived_at,
    href: "/admin/bookings/detail?id=" + encodeURIComponent(b.id),
  };
  bookingCache.set(b, { key, item });
  return item;
}
export function customerSearchItems(
  data: Data,
  includeArchived = false,
): SearchItem[] {
  const source = includeArchived
    ? {
        ...data,
        bookings: data.bookings.map((b) => ({ ...b, archived_at: null })),
      }
    : data;
  const addressesByPhone = new Map<string, Set<string>>(),
    addressesByCustomer = new Map<string, Set<string>>(),
    placesByCustomer = new Map<string, Set<string>>();
  const add = (
    map: Map<string, Set<string>>,
    key: string | undefined,
    address: string,
  ) => {
    if (!key || !address) return;
    let entries = map.get(key);
    if (!entries) {
      entries = new Set();
      map.set(key, entries);
    }
    entries.add(address);
  };
  for (const b of source.bookings) {
    if (b.archived_at) continue;
    const address = formatAddress(b);
    add(addressesByPhone, phone(b.customer_phone), address);
    add(addressesByCustomer, b.customer_id || undefined, address);
  }
  for (const place of data.places)
    add(placesByCustomer, place.customer_id, place.address);
  return customerRows(source).map((c) => {
    const addresses = [
      ...new Set([
        ...(c.id ? placesByCustomer.get(c.id) || [] : []),
        ...(c.id ? addressesByCustomer.get(c.id) || [] : []),
        ...(addressesByPhone.get(c.phone) || []),
      ]),
    ];
    return {
      id: c.phone,
      label: c.name || c.phone,
      detail: [c.phone, c.email, addresses[0]].filter(Boolean).join(" · "),
      fields: [c.email, c.phone, ...addresses],
      group: "Customers",
      href: "/admin/customers/detail?phone=" + encodeURIComponent(c.phone),
    };
  });
}
