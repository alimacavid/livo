import test from "node:test";
import assert from "node:assert/strict";
import { removable, sortBookings } from "../src/lib/admin/booking-cleanup.ts";
import { localParts, type Booking } from "../src/lib/admin/model.ts";
test("removal respects Vancouver today; past any status, future cancelled only", () => {
  const today = localParts(new Date("2026-12-04T06:59:00Z")).date;
  assert.equal(today, "2026-12-03");
  for (const status of ["pending", "confirmed", "completed", "cancelled"]) {
    assert(removable({ status, visit_date: "2026-12-02" }, today));
    assert.equal(
      removable({ status, visit_date: today }, today),
      status === "cancelled",
    );
    assert.equal(
      removable({ status, visit_date: "2026-12-17" }, today),
      status === "cancelled",
    );
  }
  assert(!removable({ status: "pending", visit_date: "" }, today));
});
test("date sorting in both directions; quotes by request date; does not mutate rows", () => {
  const rows = [
    {
      id: "a",
      visit_date: "2026-12-01",
      created_at: "2026-12-04",
      visit_time: "Morning",
    },
    {
      id: "b",
      visit_date: "2026-12-02",
      created_at: "2026-12-03",
      visit_time: "Morning",
    },
  ] as Booking[];
  for (const tab of ["upcoming", "past", "cancelled"]) {
    assert.equal(sortBookings(rows, tab, "newest")[0].id, "b");
    assert.equal(sortBookings(rows, tab, "oldest")[0].id, "a");
  }
  assert.equal(sortBookings(rows, "quotes", "newest")[0].id, "a");
  assert.equal(rows[0].id, "a");
});
