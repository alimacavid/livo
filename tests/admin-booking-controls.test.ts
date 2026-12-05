import test from "node:test";
import assert from "node:assert/strict";
import {
  lateMinutes,
  priceBreakdown,
  type Booking,
} from "../src/lib/admin/model.ts";
import { readFileSync } from "node:fs";
const b = JSON.parse(
  readFileSync(
    new URL("./fixtures/booking-live-row.json", import.meta.url),
    "utf8",
  ),
) as Booking;
test("late tags are today-only, including an agreed timestamp", () => {
  const now = new Date("2026-12-01T19:00:00Z");
  for (const date of ["2026-11-30", "2026-12-02"]) {
    assert.equal(
      lateMinutes({ ...b, visit_date: date, visit_time: "Morning" }, now),
      0,
    );
    assert.equal(
      lateMinutes(
        { ...b, visit_date: date, scheduled_start_at: "2026-11-30T16:00:00Z" },
        now,
      ),
      0,
    );
  }
  assert.equal(
    lateMinutes({ ...b, visit_date: "2026-12-01", visit_time: "Morning" }, now),
    90,
  );
});
test("stored travel is counted once, discount lines and cents reconcile", () => {
  const items = [
    { svcName: "Cleaning", price: 100.25 },
    { svcName: "Travel fee", price: 35 },
    { svcName: "First-time discount", price: -10 },
  ];
  const p = priceBreakdown({
    ...b,
    address: "123 Street, Surrey",
    first_time_discount: true,
    items,
    total: 125.25,
  });
  assert.equal(p.hasTravel, true);
  assert.equal(p.fee, 0);
  assert.equal(p.showDiscount, false);
  assert.equal(p.difference, 0);
  assert.equal(priceBreakdown({ ...b, items, total: 130.5 }).difference, 5.25);
});
test("missing travel uses address and historical discount flag retains unreconciled differences", () => {
  const row = {
    ...b,
    address: "123 Street, Surrey",
    items: [{ svcName: "Cleaning", price: 100 }],
    total: 120,
    first_time_discount: true,
  };
  const p = priceBreakdown(row);
  assert.equal(p.fee, 35);
  assert.equal(p.showDiscount, true);
  assert.equal(p.difference, -15);
  const noAddress = priceBreakdown({ ...row, address: null });
  assert.equal(noAddress.fee, null);
  assert.equal(noAddress.difference, 20);
  const unknown = priceBreakdown({
    ...row,
    items: [{ svcName: "Unknown", price: NaN }],
  });
  assert(unknown.missingPrices);
});

test("owner-verified 30 percent historical discounts reconcile rounded saved totals", () => {
  for (const [items, total] of [
    [230, 161],
    [179, 125],
    [342, 239],
  ]) {
    const p = priceBreakdown({
      ...b,
      address: "123 Main, Burnaby",
      first_time_discount: true,
      items: [{ svcName: "Service", price: items }],
      total,
    });
    assert.equal(p.discount, items - total);
    assert(p.showDiscount);
    assert.equal(p.difference, 0);
  }
  const p = priceBreakdown({
    ...b,
    address: "123 Main, Burnaby",
    first_time_discount: true,
    items: [{ svcName: "Service", price: 40 }],
    total: 0,
  });
  assert.equal(p.showDiscount, false);
  assert.equal(p.difference, -40);
});

