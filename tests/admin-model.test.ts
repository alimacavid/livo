import test from "node:test";
import assert from "node:assert/strict";
import {
  dashboard,
  lateMinutes,
  city,
  travel,
  phone,
  isAdmin,
  customerRows,
  history,
  type Booking,
  type Data,
} from "../src/lib/admin/model.ts";
const now = new Date("2026-07-28T19:00:00Z"); // Noon Vancouver, independent of host timezone.
const b: Booking = {
  id: "one",
  created_at: now.toISOString(),
  customer_name: "A",
  customer_phone: "6045550100",
  customer_email: "a@example.com",
  visit_date: "2026-07-28",
  visit_time: "Morning",
  items: [],
  total: 100,
  status: "pending",
  kind: "booking",
  is_paid: false,
};
test("window lateness is computed and stops when on site", () => {
  assert.equal(lateMinutes(b, now), 90);
  assert.equal(lateMinutes({ ...b, status: "in progress" }, now), 0);
  assert.equal(lateMinutes({ ...b, status: "cancelled" }, now), 0);
  assert.equal(lateMinutes({ ...b, kind: "quote" }, now), 0);
  assert.equal(lateMinutes({ ...b, visit_time: "Agree a visit time" }, now), 0);
});
test("agreed start instant overrides window and respects exact minutes", () => {
  assert.equal(
    lateMinutes({ ...b, scheduled_start_at: "2026-07-28T18:45:30Z" }, now),
    14,
  );
  assert.equal(
    lateMinutes({ ...b, scheduled_start_at: "2026-07-28T21:00:00Z" }, now),
    0,
  );
});
test("totals distinguish service date, paid, unpaid, unknown, quotes and cancellations", () => {
  const d = dashboard(
    [
      b,
      { ...b, id: "paid", total: 200, is_paid: true, status: "completed" },
      { ...b, id: "unknown", total: 300, is_paid: null },
      { ...b, id: "old", total: 400, visit_date: "2026-01-01" },
      { ...b, id: "cancelled", total: 500, status: "cancelled" },
      { ...b, id: "quote", total: 900, kind: "quote" },
    ],
    now,
  );
  assert.equal(d.value, 600);
  assert.equal(d.earned, 200);
  assert.equal(d.unpaidTotal, 500);
  assert.equal(d.jobs.length, 3);
  assert.equal(d.quotes, 1);
  assert.equal(d.done, 1);
});
test("city parsing avoids substring fees and counts the seven free cities", () => {
  for (const c of [
    "Port Coquitlam",
    "Coquitlam",
    "Port Moody",
    "Burnaby",
    "New Westminster",
    "Maple Ridge",
    "Pitt Meadows",
  ])
    assert.equal(travel("123 Example Street, " + c), 0);
  assert.equal(
    city("123 Example Street, PORT COQUITLAM, BC"),
    "Port Coquitlam",
  );
  assert.equal(travel("123 Example Street, North Vancouver"), 35);
  assert.equal(city("123 Coquitlam Road"), "");
  assert.equal(travel(""), null);
});
test("admin role cannot be supplied through user metadata", () => {
  assert.equal(isAdmin(null), false);
  assert.equal(isAdmin({ app_metadata: { role: "crew" } }), false);
  assert.equal(isAdmin({ app_metadata: { role: "admin" } }), true);
  assert.equal(isAdmin({ user_metadata: { role: "admin" } } as any), false);
});
test("customer history reuses profiles and includes unsaved contacts", () => {
  const d: Data = {
    bookings: [
      b,
      { ...b, id: "two", customer_phone: "+16045550100" },
      { ...b, id: "three", customer_phone: "+16045550101" },
    ],
    staff: [],
    places: [],
    details: [],
    customers: [
      { id: "c", name: "Saved", phone: "+16045550100", email: "a@example.com" },
    ],
  };
  assert.equal(phone("(604) 555-0100"), "+16045550100");
  assert.equal(customerRows(d).length, 2);
  assert.equal(history(d, "+16045550100", "c").length, 2);
});
