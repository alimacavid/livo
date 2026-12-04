import { test } from "node:test";
import assert from "node:assert/strict";
import {
  peopleCsv,
  TEAM_SKILLS,
  validateApplication,
  validAvailability,
} from "../supabase/functions/_shared/team-schema.ts";
import {
  uploadExtension,
  validateMagic,
} from "../supabase/functions/_shared/careers-files.ts";
import { crc32, zipStream } from "../supabase/functions/_shared/team-zip.ts";
const application = {
  name: "  Sample Applicant ",
  phone: "604 555 0101",
  email: "EXAMPLE@example.ca",
  city: "Coquitlam",
  skills: ["house", "driver"],
  availability: { days: ["Mon"], sessions: ["Morning"] },
  has_vehicle: true,
  has_drivers_license: true,
  note: "",
  consent: true,
};
test("application preserves portable skill IDs and normalizes contact data", () => {
  const result = validateApplication(application);
  assert.equal(result.phone, "+16045550101");
  assert.equal(result.name, "Sample Applicant");
  assert.equal(result.email, "example@example.ca");
  assert.equal(TEAM_SKILLS.length, 7);
});
test("application requires consent, real availability and known skills", () => {
  for (
    const change of [
      { consent: false },
      { availability: { days: [], sessions: ["Morning"] } },
      { availability: { days: ["Mon"], sessions: ["Midday"] } },
      { skills: ["unknown"] },
      { email: "invalid" },
      { phone: "123" },
    ]
  ) assert.throws(() => validateApplication({ ...application, ...change }));
  assert.equal(
    validAvailability({ days: ["Mon"], sessions: ["Evening"] }, true),
    true,
  );
});
test("private uploads reject mismatched formats, oversized and executable files", () => {
  assert.equal(
    uploadExtension(
      new File(["%PDF-test"], "resume.pdf", { type: "application/pdf" }),
      "resume",
    ),
    "pdf",
  );
  assert.throws(() =>
    uploadExtension(
      new File(["x"], "resume.exe", { type: "application/pdf" }),
      "resume",
    )
  );
  assert.throws(() =>
    uploadExtension(
      new File([new Uint8Array(5242881)], "photo.jpg", { type: "image/jpeg" }),
      "photo",
    )
  );
  assert.throws(() =>
    validateMagic(new TextEncoder().encode("<script>"), "pdf")
  );
  validateMagic(new TextEncoder().encode("%PDF-1.7"), "pdf");
  assert.throws(() => validateMagic(new TextEncoder().encode("PK00"), "docx"));
});
test("CSV keeps IDs and training dates and prevents spreadsheet formulas", () => {
  const csv = peopleCsv([{
    id: "stable-id",
    name: "=1+1",
    phone: "+16045550101",
    email: "test@example.ca",
    role: "Crew",
    status: "staff",
    source: "livo_staff",
    active: true,
    skills: [{
      id: "house",
      name: "House cleaning",
      trained_on: "2025-01-01",
      verified: true,
    }],
    availability: { days: ["Mon"], sessions: ["Morning"] },
  } as any]);
  assert.ok(csv.includes("stable-id"));
  assert.ok(csv.includes("'=1+1"));
  assert.ok(csv.includes("2025-01-01"));
  assert.ok(csv.includes("Morning"));
});
test("ZIP exports readable entries with CRC and rejects unsafe filenames", async () => {
  assert.equal(crc32(new TextEncoder().encode("123456789")), 0xcbf43926);
  const bytes = new Uint8Array(
    await new Response(
      zipStream([{
        name: "people.json",
        data: new TextEncoder().encode("{}"),
      }]),
    ).arrayBuffer(),
  );
  const view = new DataView(bytes.buffer);
  assert.equal(view.getUint32(0, true), 0x04034b50);
  assert.equal(view.getUint32(bytes.length - 22, true), 0x06054b50);
  assert.equal(view.getUint16(bytes.length - 12, true), 1);
  await assert.rejects(
    new Response(zipStream([{ name: "../escape", data: new Uint8Array() }]))
      .arrayBuffer(),
  );
});
