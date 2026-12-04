import test from "node:test";
import assert from "node:assert/strict";
import {
  buildNewBooking,
  defaultBookingDate,
  validateBookingDate,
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
  now: new Date("2026-07-28T12:00:00Z"),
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
test("new bookings require sessions; typed times are rejected", () => {
 assert.throws(()=>buildNewBooking({...input,time:"09:00"},catalog,{...context,scheduledStart:"2026-07-28T16:00:00Z"}));
 assert.equal(buildNewBooking(input,catalog,context).scheduled_start_at,null);
});

test("Vancouver default and save validation cross midnight without accepting stale dates",()=>{
 const before=new Date("2026-12-04T06:59:59Z"),after=new Date("2026-12-04T07:22:00Z");
 assert.equal(defaultBookingDate("",before),"2026-12-03");
 assert.equal(defaultBookingDate("",after),"2026-12-04");
 assert.equal(defaultBookingDate("2026-12-03",after),"2026-12-04");
 assert.equal(defaultBookingDate("2026-12-10",after),"2026-12-10");
 assert.doesNotThrow(()=>validateBookingDate("2026-12-03",before));
 assert.throws(()=>buildNewBooking({...input,date:"2026-12-03"},catalog,{...context,now:after}),/today or a later date.*Vancouver/);
 assert.equal(buildNewBooking({...input,date:"2026-12-04"},catalog,{...context,now:after}).visit_date,"2026-12-04");
 // Summer UTC midnight is still the previous day in Vancouver.
 assert.equal(defaultBookingDate("",new Date("2026-07-29T00:30:00Z")),"2026-07-28");
});
test("service identity and session length accompany the complete unchanged booking snapshot",()=>{
 const row=buildNewBooking({...input,city:"Victoria",postal_code:"v8w 1p6",unit:"1205"},catalog,{...context,serviceLengths:{"house/standard":2}});
 assert.equal(row.admin_service_id,"house/standard");assert.equal(row.session_length,2);
 assert.equal(row.tier,"small");assert.equal(row.division,"house");assert.equal(row.sub_service,"standard");
 assert.equal(row.unit,"1205");assert.equal(row.city,"Victoria");assert.equal(row.postal_code,"V8W 1P6");
 assert.equal(row.visit_time,"Morning");assert.equal(row.visit_date,input.date);
 assert.deepEqual(row.items.map(i=>[i.svcName,i.price]),[["Standard",200],["Oven × 2",90],["Travel fee",35],["Admin price adjustment",-25]]);
 assert.equal(row.total,300);assert.equal(row.items.reduce((sum,i)=>sum+i.price,0),row.total);
 assert.equal(buildNewBooking(input,catalog,context).session_length,1);
 assert.throws(()=>buildNewBooking({...input,service:""},catalog,context),/service/);
 assert.throws(()=>buildNewBooking({...input,service:""}, {...catalog,services:[{...catalog.services[0],id:""}]},context),/service/);
});
