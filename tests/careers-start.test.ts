import { test } from "node:test";
import assert from "node:assert/strict";
import {
  careersDatePlus,
  careersStartMax,
  careersToday,
  validateAvailableFrom,
} from "../supabase/functions/_shared/careers-start.ts";
test("start date uses Vancouver day instead of UTC midnight", () => {
  assert.equal(careersToday(new Date("2026-01-01T07:30:00Z")), "2025-12-31");
});
test("six calendar months clamps month ends and leap years", () => {
  assert.equal(careersStartMax("2026-08-31"), "2027-02-28");
  assert.equal(careersStartMax("2023-08-31"), "2024-02-29");
  assert.equal(careersDatePlus("2026-12-24", 14), "2027-01-07");
});
test("start date accepts inclusive bounds and rejects junk, impossible or out-of-range dates", () => {
  const today = "2026-12-04";
  assert.equal(validateAvailableFrom(today, today), today);
  assert.equal(validateAvailableFrom("2027-06-04", today), "2027-06-04");
  for (
    const value of [
      "2026-12-03",
      "2027-06-05",
      "2027-02-31",
      "2027-2-01",
      "tomorrow",
      123,
    ]
  ) assert.throws(() => validateAvailableFrom(value, today));
});
test("old profiles keep an unknown start date instead of an invented date", () => {
  assert.equal(validateAvailableFrom(undefined), null);
  assert.equal(validateAvailableFrom(null), null);
  assert.equal(validateAvailableFrom(""), null);
});
