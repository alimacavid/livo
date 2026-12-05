export {formatAddress} from "../../../supabase/functions/_shared/address.ts";
export const STATUS = {
  pending: "Booked",
  confirmed: "Confirmed",
  "in progress": "On site",
  completed: "Done",
  cancelled: "Cancelled",
} as const;
export const TAGS = [
  "Residential",
  "Commercial",
  "Property Manager",
  "Realtor",
  "STR Manager",
];
export const NO_FEE_CITIES = [
  "Port Coquitlam",
  "Coquitlam",
  "Port Moody",
  "Burnaby",
  "New Westminster",
  "Maple Ridge",
  "Pitt Meadows",
];
const OTHER_CITIES = [
  "Vancouver",
  "North Vancouver",
  "West Vancouver",
  "Surrey",
  "Richmond",
  "Delta",
  "Langley",
  "Abbotsford",
  "Mission",
  "White Rock",
  "Tsawwassen",
  "Chilliwack",
];
export type Staff = {
  id: string;
  name: string;
  phone: string;
  role: string;
  active: boolean;
};
export type Booking = {
  archived_at?: string | null;
  id: string;
  created_at: string;
  customer_id?: string | null;
  place_id?: string | null;
  customer_name: string;
  customer_phone: string;
  customer_email: string;
  address?: string | null;
  city?: string | null;
  postal_code?: string | null;
  unit?: string | null;
  visit_date: string;
  visit_time: string;
  items: {
    svcName: string;
    group?: string;
    size?: string;
    freq?: string;
    price: number;
  }[];
  total: number;
  status: string;
  kind: string;
  first_time_discount?: boolean;
  segment?: string | null;
  division?: string | null;
  sub_service?: string | null;
  tier?: string | null;
  business_name?: string | null;
  notes?: string | null;
  access_notes?: string | null;
  description?: string | null;
  photos?: string[] | null;
  crew_lead_id?: string | null;
  team_id?: string | null;
  session?: 'Morning' | 'Midday' | 'Afternoon' | 'Evening' | null;
  admin_service_id?: string | null;
  session_length?: number;
  crew_notified_at?: string | null;
  admin_notes?: string | null;
  is_paid?: boolean | null;
  paid_at?: string | null;
  scheduled_start_at?: string | null;
};
export type Customer = {
  id: string;
  name: string;
  phone: string;
  email: string;
  company?: string;
};
export type Place = {
  id: string;
  customer_id: string;
  label: string;
  address: string;
  access_notes?: string;
};
export type Detail = { phone: string; notes: string; tags: string[] };
export type Data = {
  bookings: Booking[];
  staff: Staff[];
  customers: Customer[];
  places: Place[];
  details: Detail[];
};
export const money = (n: number) =>
  Number.isFinite(n)
    ? new Intl.NumberFormat("en-CA", {
        style: "currency",
        currency: "CAD",
        maximumFractionDigits: 0,
      }).format(n)
    : "Unknown";

// jsonb is not guaranteed to contain the current website's item format. These
// are display adapters only: raw bookings and database values stay unchanged.
export function bookingItems(value: unknown): Booking["items"] {
  const entries = Array.isArray(value)
    ? value
    : value && typeof value === "object"
      ? [value]
      : [];
  return entries.map((value) => {
    const item =
      value && typeof value === "object"
        ? (value as Record<string, unknown>)
        : {};
    const text = (value: unknown) =>
      typeof value === "string" ? value.trim() : "";
    return {
      svcName: text(item.svcName) || text(item.name) || "Unknown service item",
      group: text(item.group),
      size: text(item.size),
      freq: text(item.freq),
      price:
        typeof item.price === "number" && Number.isFinite(item.price)
          ? item.price
          : Number.NaN,
    };
  });
}
export function bookingServiceName(booking: Booking) {
  const item = bookingItems(booking.items).find(
    (i) =>
      ![
        "Travel fee",
        "Admin price adjustment",
        "Unknown service item",
      ].includes(i.svcName),
  );
  return (
    item?.svcName ||
    (typeof booking.sub_service === "string" && booking.sub_service) ||
    (typeof booking.division === "string" && booking.division) ||
    "Unknown service"
  );
}
export function bookingStartTime(booking: Pick<Booking, "scheduled_start_at">) {
  const value = booking.scheduled_start_at;
  if (typeof value !== "string" || !value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date : null;
}
export function phone(value: string) {
  const d = value.replace(/\D/g, "");
  return d.length === 10
    ? "+1" + d
    : d.length === 11 && d[0] === "1"
      ? "+" + d
      : "+" + d;
}
export function localParts(now = new Date()) {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(now);
  const get = (k: string) => parts.find((p) => p.type === k)!.value;
  return {
    date: `${get("year")}-${get("month")}-${get("day")}`,
    minutes: +get("hour") * 60 + +get("minute"),
  };
}

// visit_date is a Postgres DATE (YYYY-MM-DD), not an instant. Compare its
// calendar string directly with today's calendar date in America/Vancouver.
export function bookingMatchesTab(
  booking: Booking,
  tab: string,
  today: string,
) {
  if (tab === "archive") return !!booking.archived_at;
  if (booking.archived_at) return false;
  if (tab === "all") return true;
  if (tab === "cancelled") return booking.status === "cancelled";
  if (tab === "quotes") return booking.kind === "quote";
  if (booking.kind !== "booking")
    return false;
  return tab === "past"
    ? booking.visit_date < today
    : booking.status !== "cancelled" && booking.visit_date >= today;
}
// Arrival windows come from the site's service catalogue. Unknown windows need an agreed time.
const END_MINUTES: Record<string, number> = {
  Morning: 630,
  Midday: 840,
  Afternoon: 1020,
  "Early Turnover": 780,
  "Standard Turnover": 900,
  "Late Turnover": 960,
};
export function bookingWindow(b: Booking) {
  if (b.session === 'Evening' || (!b.session && b.visit_time === 'Evening')) return 'Evening (old)';
  return b.session === undefined ? b.visit_time : b.session || 'Needs a time';
}
export function lateMinutes(b: Booking, now = new Date()) {
  if (b.visit_date !== localParts(now).date) return 0;
  if (b.kind !== "booking" || !["pending", "confirmed"].includes(b.status))
    return 0;
  const start = bookingStartTime(b);
  if (start) return Math.max(0, Math.floor((+now - +start) / 60000));
  const p = localParts(now),
    end = END_MINUTES[bookingWindow(b)];
  if (end === undefined) return 0;
  // Calendar-day arithmetic avoids the device timezone; actual agreed instants use UTC above.
  const days = (Date.parse(p.date) - Date.parse(b.visit_date)) / 86400000;
  return Math.max(0, Math.floor(days * 1440 + p.minutes - end));
}
export function timeKnown(b: Booking) {
  return !!bookingStartTime(b) || END_MINUTES[bookingWindow(b)] !== undefined;
}
export function timeOrder(b: Booking) {
  const start = bookingStartTime(b);
  return start
    ? localParts(start).minutes
    : (END_MINUTES[bookingWindow(b)] ?? 1440);
}
export function city(address: string | null | undefined = "") {
  if (typeof address !== "string") return "";
  const text = address.toLowerCase().replace(/\./g, "").replace(/\s+/g, " ");
  const known = [...NO_FEE_CITIES, ...OTHER_CITIES]
    .sort((a, b) => b.length - a.length)
    .find((c) =>
      new RegExp(
        `(?:^|[,\\s])${c.toLowerCase()}(?:$|\\s*,|\\s+(?:bc|british columbia|canada)\\b)`,
      ).test(text),
    );
  if (known) return known;
  // The booking flow appends ", City". Accept an explicit, non-province city segment.
  const segments = address
    .split(",")
    .slice(1)
    .map((s) =>
      s
        .trim()
        .replace(/\s+(?:BC|British Columbia|Canada)\b.*$/i, "")
        .trim(),
    );
  return (
    segments
      .reverse()
      .find(
        (s) =>
          /^[\p{L}][\p{L} .'-]{1,60}$/u.test(s) &&
          !/^(bc|british columbia|canada)$/i.test(s) &&
          !/^(unit|suite|apt|apartment)\b/i.test(s),
      ) || ""
  );
}
export function travel(address?: string | null) {
  const c = city(address);
  return !c ? null : NO_FEE_CITIES.includes(c) ? 0 : 35;
}
export function cityTravelFee(value?: string | null) {
  const name=value?.trim();
  return !name ? null : NO_FEE_CITIES.some(c=>c.toLowerCase()===name.toLowerCase()) ? 0 : 35;
}
export function bookingTravel(b: Booking) {
  return b.city?.trim() ? cityTravelFee(b.city) : travel(b.address);
}
export function priceBreakdown(b: Booking) {
  const items = bookingItems(b.items);
  const hasTravel = items.some((i) => /^travel fee$/i.test(i.svcName));
  const hasDiscount = items.some((i) =>
    /discount/i.test(i.svcName + " " + i.group),
  );
  const fee = hasTravel ? 0 : b.kind === "booking" ? bookingTravel(b) : null;
  const itemsTotal = items.reduce(
    (sum, i) => sum + (Number.isFinite(i.price) ? i.price : 0),
    0,
  );
  // Owner-verified historical rule: stored total is the rounded discounted
  // amount. Recover the saved discount rather than recomputing current prices.
  // Zero-total test records remain discrepancies, never a 100% discount.
  const showDiscount = !!b.first_time_discount && !hasDiscount && b.total > 0;
  const discount = showDiscount ? Math.max(0, itemsTotal - b.total) : 0;
  const subtotal = itemsTotal + (fee ?? 0) - discount;
  return {
    items,
    hasTravel,
    fee,
    showDiscount,
    discount,
    missingPrices: items.some((i) => !Number.isFinite(i.price)),
    difference: Math.round((b.total - subtotal) * 100) / 100,
  };
}
export function dashboard(bookings: Booking[], now = new Date()) {
  bookings = bookings.filter(b => !b.archived_at);
  const today = localParts(now).date;
  const jobs = bookings.filter(
    (b) =>
      b.kind === "booking" &&
      b.visit_date === today &&
      b.status !== "cancelled",
  );
  const unpaid = bookings.filter(
    (b) =>
      b.kind === "booking" && b.status !== "cancelled" && b.is_paid === false,
  );
  return {
    today,
    jobs,
    booked: jobs.filter((b) => ["pending", "confirmed"].includes(b.status))
      .length,
    late: jobs.filter((b) => lateMinutes(b, now) > 0),
    done: jobs.filter((b) => b.status === "completed").length,
    onsite: jobs.filter((b) => b.status === "in progress").length,
    unassigned: jobs.filter((b) => !b.crew_lead_id),
    quotes: bookings.filter(
      (b) =>
        b.kind === "quote" && !["cancelled", "completed"].includes(b.status),
    ).length,
    earned: jobs
      .filter((b) => b.is_paid === true)
      .reduce((n, b) => n + b.total, 0),
    value: jobs.reduce((n, b) => n + b.total, 0),
    unpaid,
    unpaidTotal: unpaid.reduce((n, b) => n + b.total, 0),
  };
}
export function customerRows(data: Data) {
  const rows = new Map<
    string,
    {
      phone: string;
      name: string;
      email: string;
      company?: string;
      id?: string;
    }
  >();
  for (const b of data.bookings.filter(b => !b.archived_at).reverse())
    rows.set(phone(b.customer_phone), {
      phone: phone(b.customer_phone),
      name: b.customer_name,
      email: b.customer_email,
    });
  for (const c of data.customers) {
    const key = phone(c.phone),
      previous = rows.get(key);
    rows.set(key, {
      ...c,
      name: c.name || previous?.name || key,
      email: c.email || previous?.email || "",
      phone: key,
    });
  }
  return [...rows.values()];
}
export function history(data: Data, p: string, id?: string) {
  return data.bookings.filter(
    (b) => !b.archived_at && ((id && b.customer_id === id) || phone(b.customer_phone) === p),
  );
}
export function isAdmin(
  user: { app_metadata?: Record<string, unknown> } | null,
) {
  return user?.app_metadata?.role === "admin";
}
