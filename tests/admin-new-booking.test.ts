import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNewBooking,
  suggestedPrice,
  type AdminCatalog,
  type NewBookingInput,
} from "../src/lib/admin/new-booking.ts";
const catalog: AdminCatalog = {
  travelFee: 35,
  services: [
    {
      id: "house/standard",
      name: "Standard",
      division: "house",
      sub_service: "standard",
      segment: "residential",
      tiers: [{ id: "small", name: "Small", price: 200 }],
      addons: [
        { id: "oven", name: "Oven", price: 45, unit: "each", qty: true },
      ],
      times: [{ id: "Morning", sub: "8–10:30" }],
    },
  ],
};
const input: NewBookingInput = {
  name: " Alex ",
  phone: "(604) 555-0101",
  email: "",
  address: "100 Example Street, Vancouver",
  service: "house/standard",
  tier: "small",
  addons: { oven: 2 },
  date: "2026-07-28",
  time: "Morning",
  price: "300",
  crew: "lead",
  notes: "Admin notes",
};
const context = {
  activeCrewIds: ["lead"],
  customerId: "customer-id",
  placeId: "place-id",
};
test("snapshots existing customer, selected service/add-ons, travel, explicit total and notes", () => {
  const row = buildNewBooking(input, catalog, context);
  assert.equal(row.customer_phone, "+16045550101");
  assert.equal(row.customer_name, "Alex");
  assert.equal(row.customer_email, "");
  assert.equal(row.total, 300);
  assert.equal(row.customer_id, "customer-id");
  assert.equal(row.place_id, "place-id");
  assert.equal(row.crew_lead_id, "lead");
  assert.equal(row.is_paid, false);
  assert.equal(row.notes, "Admin notes");
  assert.equal(
    row.items.reduce((n, i) => n + i.price, 0),
    300,
  );
  assert.equal(row.items.find((i) => i.svcName === "Travel fee")?.price, 35);
  assert.equal(
    row.items.find((i) => i.svcName === "Admin price adjustment")?.price,
    -25,
  );
});
test("catalogue suggestion responds to add-ons and fee city without overriding final total", () => {
  assert.equal(
    suggestedPrice(
      catalog.services[0],
      "small",
      { oven: 2 },
      input.address,
      35,
    ),
    325,
  );
  assert.equal(
    suggestedPrice(
      catalog.services[0],
      "small",
      {},
      "100 Example, Port Coquitlam",
      35,
    ),
    200,
  );
});

test('structured city is saved and controls travel instead of address parsing',()=>{
 const row=buildNewBooking({...input,address:'123 Unparsed Street',city:'Victoria',postal_code:'v8w 1p6'},catalog,context);
 assert.equal(row.city,'Victoria');assert.equal(row.postal_code,'V8W 1P6');assert.equal(row.items.find(i=>i.svcName==='Travel fee')?.price,35);
 const free=buildNewBooking({...input,address:'123 Street, Vancouver',city:'burnaby'},catalog,context);
 assert(!free.items.some(i=>i.svcName==='Travel fee'));
 assert.equal(suggestedPrice(catalog.services[0],'small',{},'123 Street, Vancouver',35,'Burnaby'),200);
 assert.throws(()=>buildNewBooking({...input,city:''},catalog,context),/city/);
});
test('optional units are stored separately and never exceed 20 characters',()=>{
 assert.equal(buildNewBooking({...input,unit:'1205'},catalog,context).unit,'1205');
 assert(!Object.hasOwn(buildNewBooking({...input,unit:''},catalog,context),'unit'));
 assert.throws(()=>buildNewBooking({...input,unit:'x'.repeat(21)},catalog,context),/Unit \/ Suite/);
});
test("invalid contacts, dates, service, price, quantities and inactive crew cannot be submitted", () => {
  for (const patch of [
    { name: "" },
    { phone: "123" },
    { email: "bad" },
    { address: "" },
    { service: "missing" },
    { tier: "missing" },
    { date: "2026-02-31" },
    { time: "25:00" },
    { price: "" },
    { price: "1.50" },
    { price: "-1" },
    { price: "2147483648" },
    { addons: { oven: -1 } },
    { addons: { unknown: 1 } },
    { crew: "inactive" },
  ])
    assert.throws(() =>
      buildNewBooking(
        { ...input, ...patch } as NewBookingInput,
        catalog,
        context,
      ),
    );
});
test("quote-based service requires an explicit agreed total and persists reconciled items", () => {
  const quotes = {
    ...catalog,
    services: [
      {
        ...catalog.services[0],
        tiers: [{ id: "small", name: "Agreed scope", price: null }],
      },
    ],
  };
  assert.equal(
    suggestedPrice(quotes.services[0], "small", {}, input.address, 35),
    null,
  );
  const row = buildNewBooking(input, quotes, context);
  assert.equal(row.total, 300);
  assert.equal(
    row.items.reduce((n, i) => n + i.price, 0),
    300,
  );
});
test("exact start times need a resolved timestamp; windows leave the timestamp unset", () => {
  assert.throws(() =>
    buildNewBooking({ ...input, time: "09:00" }, catalog, context),
  );
  const row = buildNewBooking({ ...input, time: "09:00" }, catalog, {
    ...context,
    scheduledStart: "2026-07-28T16:00:00Z",
  });
  assert.equal(row.scheduled_start_at, "2026-07-28T16:00:00Z");
  assert.equal(
    buildNewBooking(input, catalog, context).scheduled_start_at,
    null,
  );
});
