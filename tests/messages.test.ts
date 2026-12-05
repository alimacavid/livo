import test from "node:test";
import assert from "node:assert/strict";
import {
  customerQuietHours,
  historyPath,
  providerState,
  textPhone,
  validateText,
} from "../supabase/functions/_shared/admin-text-model.ts";
import {
  crewJobText,
  crewRecipients,
  customerText,
  sessionJobs,
} from "../src/lib/admin/message-model.ts";
import {
  handleTexts,
  type TextPorts,
} from "../supabase/functions/admin-texts/handler.ts";
const job: any = {
  id: "job",
  customer_name: "Alex Smith",
  customer_phone: "6045550199",
  visit_date: "2026-12-17",
  visit_time: "Midday",
  session: "Midday",
  session_length: 1,
  kind: "booking",
  status: "confirmed",
  address: "2789 Shaughnessy St",
  unit: "1205",
  city: "Port Coquitlam",
  notes: "Bring supplies",
  access_notes: "Side door",
  items: [{ svcName: "House cleaning" }],
  team_id: "team",
};
test("text phones normalize Canadian/US forms and reject malformed/foreign numbers", () => {
  for (
    const phone of [
      "6045550199",
      "604 555 0199",
      "(604) 555-0199",
      "+1 604 555 0199",
      "16045550199",
    ]
  ) assert.equal(textPhone(phone), "+16045550199");
  for (
    const phone of ["", "123", "+44 20 7946 0123", "1045550199", "6040550199"]
  ) assert.equal(textPhone(phone), null);
});
test("quiet hours use Vancouver, including daylight saving and boundary hours", () => {
  for (
    const [date, quiet] of [
      ["2026-12-05T03:59Z", false],
      ["2026-12-05T04:00Z", true],
      ["2026-12-05T14:59Z", true],
      ["2026-12-05T15:00Z", false],
      ["2025-12-05T04:59Z", false],
      ["2025-12-05T05:00Z", true],
      ["2026-07-05T04:00Z", true],
      ["2026-07-05T15:00Z", false],
    ] as const
  ) assert.equal(customerQuietHours(new Date(date)), quiet, date);
});
test("job templates preserve unit/city, current session hours, notes and first name", () => {
  const body = crewJobText(job);
  for (
    const part of [
      "#1205",
      "Shaughnessy",
      "Port Coquitlam",
      "Midday",
      "11:00 am–2:00 pm",
      "Side door",
      "Bring supplies",
      "Customer: Alex.",
    ]
  ) assert(body.includes(part), part);
  assert(!body.includes("Customer: Alex Smith"));
  assert(customerText(job, "on_the_way").includes("on the way"));
  assert(
    customerText({
      ...job,
      visit_time: "Standard Turnover",
      session: undefined,
    }, "reminder").includes("Midday"),
  );
  assert.equal(customerText(job, "custom"), "");
  assert(
    customerText({ ...job, visit_date: "" }, "reminder").includes(
      "Date to confirm",
    ),
  );
});
test("crew previews use dated teams, skip missing/invalid phones and deduplicate phones", () => {
  const state: any = {
    people: [{ id: "a", name: "Lead", phone: "6045550101" }, {
      id: "b",
      name: "No Phone",
      phone: "",
    }, { id: "c", name: "Same Phone", phone: "+16045550101" }],
    daily: [{ date: job.visit_date, team_id: "team", lead_id: "a" }],
    members: [{ date: job.visit_date, team_id: "team", person_id: "a" }, {
      date: job.visit_date,
      team_id: "team",
      person_id: "b",
    }, { date: job.visit_date, team_id: "team", person_id: "c" }],
  };
  const result = crewRecipients([job], state, { staff: [] } as any);
  assert.equal(result.recipients.length, 1);
  assert.deepEqual(result.skipped, ["No Phone: no phone"]);
  assert.equal(result.recipients[0].person_id, "a");
  assert.equal(result.recipients[0].booking_id, "job");
  assert.deepEqual(
    crewRecipients(
      [{ ...job, team_id: null, crew_lead_id: "a" }],
      state,
      { staff: [] } as any,
    ).recipients.map((r) => r.name),
    ["Lead"],
  );
});
test("session actions include spans and exclude cancelled, archived and other-team jobs", () => {
  const rows = [{ ...job, session: "Morning", session_length: 2 }, {
    ...job,
    id: "cancel",
    status: "cancelled",
  }, { ...job, id: "archive", archived_at: "now" }];
  assert.equal(sessionJobs(rows, job.visit_date, "Midday", "team").length, 1);
  assert.equal(sessionJobs(rows, job.visit_date, "Afternoon").length, 0);
});
test("history pagination cannot send secrets to a different host/account and statuses are explicit", () => {
  assert.equal(
    historyPath(null, "ACtest"),
    "/2010-04-01/Accounts/ACtest/Messages.json",
  );
  for (
    const path of [
      "https://evil.example/",
      "//evil.example/",
      "/2010-04-01/Accounts/ACother/Messages.json",
      "https://user:pass@api.twilio.com/2010-04-01/Accounts/ACtest/Messages.json",
    ]
  ) assert.throws(() => historyPath(path, "ACtest"));
  assert.equal(providerState("undelivered"), "failed");
  assert.equal(providerState("queued"), "sent");
  assert.equal(providerState("unknown"), "pending");
  assert.throws(() => validateText(" "));
  assert.throws(() => validateText("a".repeat(1601)));
});
const request = (body: any, method = "POST") =>
  new Request("https://test.invalid", {
    method,
    headers: { Authorization: "Bearer fixture" },
    ...(method === "POST" ? { body: JSON.stringify(body) } : {}),
  });
const input = {
  action: "send",
  request_id: "00000000-0000-4000-8000-000000000001",
  body: "Fixture text",
  recipients: [{ name: "Alex", phone: "+16045550199", type: "customer" }],
  quiet_hours_confirmed: true,
};
function ports(overrides: Partial<TextPorts> = {}): TextPorts {
  return {
    authorize: async () => "admin",
    resolve: async () => input.recipients as any,
    reserve: async () => ({
      created: true,
      messages: input.recipients.map((r, i) => ({
        ...r,
        id: String(i),
        status: "pending",
        body: input.body,
      })),
    }),
    dispatch: async () => ({ sid: "SMfixture", status: "queued" }),
    finish: async () => {},
    history: async () => ({ imported: 0, next_cursor: null }),
    now: () => new Date("2026-12-05T20:00Z"),
    ...overrides,
  };
}
test("Edge function refuses non-admins before resolving, reserving or dispatching", async () => {
  let called = false;
  const result = await handleTexts(
    request(input),
    ports({
      authorize: async () => {
        throw Error("no admin");
      },
      resolve: async () => {
        called = true;
        return [];
      },
    }),
  );
  assert.equal(result.status, 403);
  assert.equal(called, false);
  assert.equal(
    (await handleTexts(request({}, "OPTIONS"), ports())).status,
    200,
  );
});
test("customer quiet-hour confirmation is enforced on server, not only UI", async () => {
  let reserved = false;
  const result = await handleTexts(
    request({ ...input, quiet_hours_confirmed: false }),
    ports({
      now: () => new Date("2026-12-05T05:00Z"),
      reserve: async () => {
        reserved = true;
        throw Error("unreachable");
      },
    }),
  );
  assert.equal(result.status, 409);
  assert.equal(reserved, false);
});
test("provider failure and success are persisted per recipient", async () => {
  const finished: any[] = [];
  const result = await handleTexts(
    request(input),
    ports({
      resolve: async () =>
        [...input.recipients, {
          name: "Crew",
          phone: "+16045550101",
          type: "crew",
        }] as any,
      reserve: async () => ({
        created: true,
        messages: [{
          id: "a",
          name: "A",
          phone: "+16045550199",
          type: "customer",
          body: "text",
          status: "pending",
        }, {
          id: "b",
          name: "B",
          phone: "+16045550101",
          type: "crew",
          body: "text",
          status: "pending",
        }],
      }),
      dispatch: async (row) => {
        if (row.id === "a") throw Error("Twilio 21610: blocked");
        return { sid: "SMb", status: "queued" };
      },
      finish: async (row, patch) => {
        finished.push({ id: row.id, ...patch });
      },
    }),
  );
  assert.equal(result.status, 200);
  assert.equal(finished.length, 2);
  assert.equal(finished.find((r) => r.id === "a").status, "failed");
  assert.equal(finished.find((r) => r.id === "b").twilio_sid, "SMb");
});
test("failed Twilio SID is retained and retry of a reserved request never sends twice", async () => {
  const patches: any[] = [];
  await handleTexts(
    request(input),
    ports({
      dispatch: async () => ({
        sid: "SMfailed",
        status: "failed",
        error: "Provider failure",
      }),
      finish: async (_, patch) => {
        patches.push(patch);
      },
    }),
  );
  assert.equal(patches[0].twilio_sid, "SMfailed");
  assert.equal(patches[0].status, "failed");
  let sent = 0;
  const result = await handleTexts(
    request(input),
    ports({
      reserve: async () => ({ created: false, messages: [] }),
      dispatch: async () => {
        sent++;
        return { sid: "bad", status: "queued" };
      },
    }),
  );
  assert.equal(result.status, 200);
  assert.equal(sent, 0);
});
test("rate limit and reservation failures send nothing; log-write failure is not retried", async () => {
  let sent = 0;
  const result = await handleTexts(
    request(input),
    ports({
      reserve: async () => {
        throw Error("Limit: 30 texts per minute.");
      },
      dispatch: async () => {
        sent++;
        return { sid: "bad", status: "queued" };
      },
    }),
  );
  assert.equal(result.status, 429);
  assert.equal(sent, 0);
  const failed = await handleTexts(
    request(input),
    ports({
      dispatch: async () => {
        sent++;
        return { sid: "SM1", status: "queued" };
      },
      finish: async () => {
        throw Error("Log unavailable");
      },
    }),
  );
  assert.equal(failed.status, 500);
  assert.equal(sent, 1);
});
