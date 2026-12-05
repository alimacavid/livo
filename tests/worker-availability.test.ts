import { test } from "node:test";
import assert from "node:assert/strict";
import {
  validateApplication,
  validAvailability,
  WORK_SESSIONS,
  WORK_SHIFT_HOURS,
  workerAvailability,
  workerShiftLabel,
} from "../supabase/functions/_shared/team-schema.ts";
import { SESSIONS } from "../src/lib/admin/roster-model.ts";
test("worker shifts have their own hours, independent of the three booking sessions", () => {
  assert.deepEqual(WORK_SESSIONS, [
    "Morning",
    "Afternoon",
    "Evening",
    "Overnight",
  ]);
  assert.deepEqual(WORK_SHIFT_HOURS, {
    Morning: "6 am–12 pm",
    Afternoon: "12–5 pm",
    Evening: "5–10 pm",
    Overnight: "10 pm–6 am",
  });
  assert.deepEqual(SESSIONS, ["Morning", "Midday", "Afternoon"]);
  assert.ok(
    validAvailability({ days: ["Mon"], sessions: [...WORK_SESSIONS] }, true),
  );
  assert.equal(
    validAvailability({ days: ["Mon"], sessions: ["Midday"] }, true),
    false,
  );
});
test("legacy Midday becomes Afternoon without changing days or the original read input", () => {
  const value = {
    days: ["Mon", "Thu"],
    sessions: ["Morning", "Midday", "Afternoon"],
  };
  assert.deepEqual(workerAvailability(value), {
    days: ["Mon", "Thu"],
    sessions: ["Morning", "Afternoon"],
  });
  assert.deepEqual(value.sessions, ["Morning", "Midday", "Afternoon"]);
  assert.equal(workerShiftLabel("Overnight"), "Overnight · 10 pm–6 am");
});
test("vehicle and licence each require an explicit boolean; an explicit No is valid", () => {
  const input = {
    name: "Fixture",
    phone: "6045550101",
    email: "fixture@example.ca",
    city: "Coquitlam",
    skills: [],
    availability: { days: ["Mon"], sessions: ["Evening", "Overnight"] },
    has_vehicle: false,
    has_drivers_license: false,
    note: "",
    consent: true,
  };
  assert.equal(validateApplication(input).has_vehicle, false);
  for (const key of ["has_vehicle", "has_drivers_license"]) {
    for (const value of [null, undefined, "false"]) {
      assert.throws(
        () => validateApplication({ ...input, [key]: value } as any),
        /Please choose Yes or No/,
      );
    }
  }
});
