import test from "node:test";
import assert from "node:assert/strict";
import {
  bookingMatchesTab,
  localParts,
  type Booking,
} from "../src/lib/admin/model.ts";

const base: Booking = {
  id: "example",
  created_at: "2026-11-01T00:00:00Z",
  customer_name: "Example",
  customer_phone: "+16045550101",
  customer_email: "example@example.com",
  visit_date: "2026-11-29",
  visit_time: "Morning",
  items: [{ svcName: "Cleaning", price: 200 }],
  total: 200,
  kind: "booking",
  status: "pending",
  is_paid: null,
};
test("verified database shape: 31 pending past bookings and 1 cancelled", () => {
  const rows = Array.from({ length: 31 }, (_, i) => ({
    ...base,
    id: String(i),
    visit_date: i === 0 ? "2026-07-27" : "2026-11-29",
  }));
  rows.push({
    ...base,
    id: "cancelled",
    status: "cancelled",
    visit_date: "2026-11-26",
  });
  const today = localParts(new Date("2026-11-30T20:00:00Z")).date;
  assert.equal(
    rows.filter((b) => bookingMatchesTab(b, "past", today)).length,
    31,
  );
  assert.equal(
    rows.filter((b) => bookingMatchesTab(b, "cancelled", today)).length,
    1,
  );
  assert.equal(
    rows.filter((b) => bookingMatchesTab(b, "upcoming", today)).length,
    0,
  );
  assert.equal(
    rows.filter((b) => bookingMatchesTab(b, "quotes", today)).length,
    0,
  );
});
test("past/upcoming depend on calendar date, never completion status", () => {
  for (const status of ["pending", "confirmed", "in progress", "completed"]) {
    assert(bookingMatchesTab({ ...base, status }, "past", "2026-11-30"));
    assert(!bookingMatchesTab({ ...base, status }, "upcoming", "2026-11-30"));
    assert(
      bookingMatchesTab(
        { ...base, status, visit_date: "2026-11-30" },
        "upcoming",
        "2026-11-30",
      ),
    );
    assert(
      bookingMatchesTab(
        { ...base, status, visit_date: "2026-12-01" },
        "upcoming",
        "2026-11-30",
      ),
    );
    assert(
      !bookingMatchesTab(
        { ...base, status, visit_date: "2026-12-01" },
        "past",
        "2026-11-30",
      ),
    );
  }
  assert(
    !bookingMatchesTab({ ...base, status: "cancelled" }, "past", "2026-11-30"),
  );
  assert(
    !bookingMatchesTab(
      { ...base, status: "cancelled", visit_date: "2026-12-01" },
      "upcoming",
      "2026-11-30",
    ),
  );
});
test("quotes include every date/status; cancelled includes every kind", () => {
  for (const visit_date of ["2026-07-27", "2026-11-30", "2026-12-15"])
    for (const status of ["pending", "confirmed", "completed", "cancelled"]) {
      const quote = { ...base, kind: "quote", visit_date, status };
      assert(bookingMatchesTab(quote, "quotes", "2026-11-30"));
      assert(!bookingMatchesTab(quote, "past", "2026-11-30"));
      assert(!bookingMatchesTab(quote, "upcoming", "2026-11-30"));
      assert.equal(
        bookingMatchesTab(quote, "cancelled", "2026-11-30"),
        status === "cancelled",
      );
    }
});
test("UTC midnight and device timezone never shift a plain visit_date", () => {
  const today = localParts(new Date("2026-07-29T01:00:00Z")).date;
  assert.equal(today, "2026-07-28");
  assert(
    bookingMatchesTab({ ...base, visit_date: "2026-07-28" }, "upcoming", today),
  );
  assert(
    !bookingMatchesTab({ ...base, visit_date: "2026-07-28" }, "past", today),
  );
  assert(
    bookingMatchesTab({ ...base, visit_date: "2026-07-27" }, "past", today),
  );
});
