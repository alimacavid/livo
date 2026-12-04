import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  city,
  travel,
  bookingMatchesTab,
  bookingItems,
  bookingServiceName,
  bookingStartTime,
  lateMinutes,
  timeKnown,
  timeOrder,
  money,
  type Booking,
} from "../src/lib/admin/model.ts";

// Synthetic values, full database shape: no shortened demo-booking model.
const raw = JSON.parse(
  readFileSync(
    new URL("./fixtures/booking-live-row.json", import.meta.url),
    "utf8",
  ),
);
test("exact nullable REST record keeps Morning, unknown payment, null crew and date-only classification", () => {
  const row: Booking = raw;
  assert.equal(row.visit_time, "Morning");
  assert.equal(row.is_paid, null);
  assert.equal(row.crew_lead_id, null);
  assert.equal(row.scheduled_start_at, null);
  assert.equal(city(row.address), "");
  assert.equal(travel(row.address), null);
  assert.equal(timeKnown(row), true);
  assert.equal(timeOrder(row), 630);
  assert.equal(bookingStartTime(row), null);
  assert.equal(bookingServiceName(row), "House Cleaning");
  assert.equal(money(row.total), "$285");
  assert(bookingMatchesTab(row, "past", "2026-11-30"));
  assert.equal(lateMinutes(row, new Date("2026-11-29T19:00:00Z")) >= 0, true);
});
test("all 32 full-shape records survive display adaptation; Past 32 (all statuses) and Cancelled 1", () => {
  const rows: Booking[] = Array.from({ length: 32 }, (_, i) => ({
    ...raw,
    id: `11111111-1111-4111-8111-${String(i + 1).padStart(12, "0")}`,
    status: i === 31 ? "cancelled" : "pending",
    ...(i >= 30
      ? {
          division: "legacy-division",
          sub_service: "legacy-sub-service",
          address: "100 Example, Coquitlam",
        }
      : {}),
  }));
  const display = rows.map((row) => ({
    id: row.id,
    service: bookingServiceName(row),
    city: city(row.address),
    timeKnown: timeKnown(row),
    amount: money(row.total),
  }));
  assert.equal(display.length, 32);
  assert.equal(new Set(display.map((row) => row.id)).size, 32);
  assert.equal(
    rows.filter((row) => bookingMatchesTab(row, "past", "2026-11-30")).length,
    32,
  );
  assert.equal(
    rows.filter((row) => bookingMatchesTab(row, "cancelled", "2026-11-30"))
      .length,
    1,
  );
  assert.equal(rows.filter((row) => row.address === null).length, 30);
});
test("unrecognized service metadata, JSON item shapes and time show placeholders without rejecting a record", () => {
  const row = {
    ...raw,
    items: [null, { svcName: { old: "format" }, price: null }],
    visit_time: "Unrecognized window",
  } as Booking;
  assert.equal(bookingServiceName(row), "Unknown service");
  assert.equal(timeKnown(row), false);
  assert.equal(bookingItems(row.items).length, 2);
  assert.equal(money(bookingItems(row.items)[1].price), "Unknown");
  assert.equal(
    bookingServiceName({
      ...row,
      items: { legacy: "JSON" } as unknown as Booking["items"],
    }),
    "Unknown service",
  );
  assert.equal(
    bookingServiceName({
      ...row,
      division: "unknown-division",
      sub_service: "unknown-service",
    }),
    "unknown-service",
  );
  assert(bookingMatchesTab(row, "past", "2026-11-30"));
});
test("invalid optional agreed timestamp cannot throw during time rendering", () => {
  const row = { ...raw, scheduled_start_at: "not a timestamp" } as Booking;
  assert.equal(bookingStartTime(row), null);
  assert.equal(timeKnown(row), true);
  assert.equal(timeOrder(row), 630);
  assert(Number.isFinite(lateMinutes(row, new Date("2026-11-30T20:00:00Z"))));
});
