import { phone, city, travel, cityTravelFee, localParts, type Booking } from "./model.ts";
import {SESSIONS} from './roster-model.ts';

export type AdminService = {
  id: string;
  name: string;
  division: string;
  sub_service: string;
  segment: "residential" | "commercial";
  tiers: { id: string; name: string; price: number | null }[];
  addons: {
    id: string;
    name: string;
    price: number;
    unit: string;
    qty?: boolean;
  }[];
  times: { id: string; sub: string }[];
};
export type AdminCatalog = { services: AdminService[]; travelFee: number };
export type NewBookingInput = {
  name: string;
  phone: string;
  email: string;
  address: string;
  city?: string;
  postal_code?: string;
  unit?: string;
  service: string;
  tier: string;
  addons: Record<string, number>;
  date: string;
  time: string;
  price: string;
  crew: string;
  notes: string;
};
export type NewBookingPayload = Pick<
  Booking,
  | "customer_name"
  | "customer_phone"
  | "customer_email"
  | "address"
  | "city"
  | "postal_code"
  | "unit"
  | "division"
  | "sub_service"
  | "tier"
  | "items"
  | "total"
  | "visit_date"
  | "visit_time"
  | "notes"
  | "crew_lead_id"
> & {
  admin_service_id: string;
  session_length: number;
  segment: "residential" | "commercial";
  customer_id?: string;
  place_id?: string;
  scheduled_start_at: string | null;
  is_paid: false;
  first_time_discount: false;
};


export function validateBookingDate(date: string, now = new Date()) {
  const parsed = new Date(date + "T00:00:00Z");
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !Number.isFinite(+parsed) || parsed.toISOString().slice(0,10)!==date)
    throw new Error("Choose a valid visit date.");
  if (date < localParts(now).date)
    throw new Error("Choose today or a later date (Vancouver time).");
}
export function defaultBookingDate(requested = "", now = new Date()) {
  try { validateBookingDate(requested, now); return requested; }
  catch { return localParts(now).date; }
}

export function suggestedPrice(
  service: AdminService,
  tierId: string,
  quantities: Record<string, number>,
  address: string,
  travelFee: number,
  cityName?: string,
) {
  const tier = service.tiers.find((t) => t.id === tierId);
  if (!tier || tier.price === null) return null;
  return (
    tier.price +
    service.addons.reduce(
      (sum, a) => sum + a.price * (quantities[a.id] || 0),
      0,
    ) +
    ((cityName !== undefined ? cityTravelFee(cityName) : travel(address)) === 35 ? travelFee : 0)
  );
}

// The database stores whole CAD dollars. Keep all entered prices within int4.
export function buildNewBooking(
  input: NewBookingInput,
  catalog: AdminCatalog,
  context: {
    activeCrewIds: string[];
    customerId?: string;
    placeId?: string;
    scheduledStart?: string;
    now?: Date;
    serviceLengths?: Record<string, number>;
  },
): NewBookingPayload {
  const name = input.name.trim(),
    normalized = phone(input.phone),
    email = input.email.trim(),
    address = input.address.trim();
  if (!name || name.length > 120)
    throw new Error("Enter a customer name (up to 120 characters).");
  if (!/^\+[1-9]\d{7,14}$/.test(normalized))
    throw new Error(
      "Enter a valid phone number, including country code for numbers outside Canada/US.",
    );
  if (
    email &&
    (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 200)
  )
    throw new Error("Enter a valid email address or leave it blank.");
  if (!address || address.length > 300)
    throw new Error("Enter an address (up to 300 characters).");
  const cityName=input.city?.trim() ?? city(address), postalCode=input.postal_code?.trim().toUpperCase() || "";
  if ((input.city !== undefined && !cityName) || cityName.length>120) throw new Error("Enter the city (up to 120 characters).");
  const unit=input.unit?.trim() || "";
  if(unit.length>20) throw new Error("Keep Unit / Suite under 20 characters.");
  if (postalCode.length>20) throw new Error("Keep the postal code under 20 characters.");
  const service = catalog.services.find((s) => s.id === input.service),
    tier = service?.tiers.find((t) => t.id === input.tier);
  if (!service || !service.id?.trim() || !tier)
    throw new Error("Choose a service and service option.");
  validateBookingDate(input.date, context.now);
  const sessionLength=context.serviceLengths?.[service.id] ?? 1;
  if(!Number.isInteger(sessionLength) || sessionLength<1 || sessionLength>3)throw new Error("Check this service’s session length in settings.");
  if (!(service.division === 'airbnb-cleaning' ? service.times.some(t=>t.id===input.time) : SESSIONS.includes(input.time as any)))
    throw new Error(
      "Choose an available session or Airbnb arrival window.",
    );
  if (
    !input.price.trim() ||
    !/^\d+$/.test(input.price) ||
    !Number.isSafeInteger(Number(input.price)) ||
    Number(input.price) > 2147483647
  )
    throw new Error(
      "Enter a whole-dollar total price from $0 to $2,147,483,647.",
    );
  const total = Number(input.price);
  if (input.crew && !context.activeCrewIds.includes(input.crew))
    throw new Error("Choose an active crew lead or leave unassigned.");
  if (input.notes.length > 10000)
    throw new Error("Keep notes under 10,000 characters.");
  for (const [id, quantity] of Object.entries(input.addons)) {
    const addon = service.addons.find((a) => a.id === id);
    if (
      !addon ||
      !Number.isInteger(quantity) ||
      quantity < 0 ||
      quantity > (addon.qty ? 99 : 1)
    )
      throw new Error("Check the selected add-on quantities.");
  }
  const extras: Booking["items"] = service.addons
    .filter((a) => (input.addons[a.id] || 0) > 0)
    .map((a) => ({
      svcName:
        a.name + (input.addons[a.id] > 1 ? " × " + input.addons[a.id] : ""),
      group: "Add-on",
      size: a.unit,
      freq: "One-Time",
      price: a.price * input.addons[a.id],
    }));
  if (cityTravelFee(cityName) === 35)
    extras.push({
      svcName: "Travel fee",
      group: cityName,
      price: catalog.travelFee,
    });
  const extrasTotal = extras.reduce((sum, i) => sum + i.price, 0);
  const items: Booking["items"] = [
    {
      svcName: service.name,
      group: service.division,
      size: tier.name,
      freq: "One-Time",
      price: tier.price ?? Math.max(0, total - extrasTotal),
    },
    ...extras,
  ];
  const adjustment = total - items.reduce((sum, i) => sum + i.price, 0);
  if (adjustment)
    items.push({ svcName: "Admin price adjustment", price: adjustment });
  return {
    customer_name: name,
    customer_phone: normalized,
    customer_email: email,
    address,
    city: cityName || null,
    postal_code: postalCode || null,
    ...(unit ? {unit} : {}),
    admin_service_id: service.id,
    session_length: sessionLength,
    division: service.division,
    sub_service: service.sub_service,
    tier: tier.id,
    segment: service.segment,
    items,
    total,
    visit_date: input.date,
    visit_time: input.time,
    crew_lead_id: input.crew || null,
    notes: input.notes.trim(),
    ...(context.customerId ? { customer_id: context.customerId } : {}),
    ...(context.placeId ? { place_id: context.placeId } : {}),
    scheduled_start_at: null,
    is_paid: false,
    first_time_discount: false,
  };
}
