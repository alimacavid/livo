import { setClient } from "./support/crew-db.ts";
import {
  type CrewJob,
  crewMessage,
  nextDate,
  nightlyMessage,
  vancouverParts,
} from "../supabase/functions/_shared/crew-message.ts";
import { fingerprint } from "../supabase/functions/_shared/crew.ts";
const assert = (value: unknown, message = "Assertion failed") => {
  if (!value) throw new Error(message);
};
let handler: (req: Request) => Promise<Response>;
// Capture handlers; no server binds a port and no live network is allowed.
Deno.serve = ((fn: typeof handler) => {
  handler = fn;
  return {} as any;
}) as typeof Deno.serve;
await import("../supabase/functions/admin-crew-text/index.ts");
const single = handler!;
await import("../supabase/functions/crew-next-day/index.ts");
const nightly = handler!;
await import("../supabase/functions/send-booking-confirmation/index.ts");
const bookingHandler = handler!;
const job: CrewJob = {
  id: "00000000-0000-4000-8000-000000000001",
  kind: "booking",
  status: "pending",
  crew_lead_id: "lead",
  customer_name: "Alex PrivateSurname",
  visit_date: "2026-12-03",
  visit_time: "Morning",
  address: "123 Test St, Port Coquitlam, BC",
  access_notes: "Use side door",
  items: [{ svcName: "House cleaning" }],
};
const lead = { id: "lead", active: true, phone: "+16045550100" };
function database(role = "admin") {
  const logs = new Map<string, any>(), updates: any[] = [];
  const db: any = {
    auth: {
      getUser: async () => ({
        data: { user: { id: "scheduler", app_metadata: { role } } },
        error: null,
      }),
    },
    rpc: async () => ({
      data: [{ session: "Morning", available: true }],
      error: null,
    }),
    from: (table: string) => {
      let op = "select", payload: any, key = "", ranged = false;
      const q: any = {};
      for (const method of ["select", "eq", "neq", "not", "order", "range"]) {
        q[method] = (...args: any[]) => {
          if (method === "range") ranged = true;
          if (method === "eq" && args[0] === "dedupe_key") key = args[1];
          return q;
        };
      }
      for (const method of ["insert", "update"]) {
        q[method] = (value: any) => {
          op = method;
          payload = value;
          return q;
        };
      }
      const result = () => {
        if (table === "crew_sms_log") {
          if (op === "insert") {
            if (logs.has(payload.dedupe_key)) {
              return { error: { code: "23505" } };
            }
            logs.set(payload.dedupe_key, {
              id: payload.dedupe_key,
              ...payload,
            });
            return { data: { id: payload.dedupe_key } };
          }
          if (op === "update") {
            const row = [...logs.values()].find((r) => r.state !== "sent");
            Object.assign(row, payload);
            return { data: { id: row.id } };
          }
          return { data: logs.get(key) };
        }
        if (table === "bookings" && op === "update") {
          updates.push(payload);
          return { data: { id: job.id } };
        }
        if (table === "bookings" && op === "insert") {
          return {
            data: { id: job.id },
            error: { message: "That time is no longer available. Please choose another." },
          };
        }
        const row = table === "staff" ? lead : job;
        return { data: ranged ? [row] : row, error: null };
      };
      q.single = async () => result();
      q.maybeSingle = q.single;
      q.then = (resolve: any, reject: any) =>
        Promise.resolve(result()).then(resolve, reject);
      return q;
    },
  };
  setClient(db);
  return { db, logs, updates };
}
const request = (body: unknown, authorized = true) =>
  new Request("https://test.invalid", {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      ...(authorized ? { Authorization: "Bearer test-admin-jwt" } : {}),
    },
    body: JSON.stringify(body),
  });
Deno.test("crew message reveals first name and last initial only, and exact access notes", () => {
  const text = crewMessage(job);
  assert(text.includes("Customer: Alex P. Access: Use side door."));
  assert(!text.includes("PrivateSurname"));
  const digest = nightlyMessage(job.visit_date, [job]);
  assert(digest.includes("Morning · House cleaning · Port Coquitlam"));
  assert(!digest.includes("123 Test St"));
  assert(!digest.includes("Use side door"));
});
Deno.test("crew previews and nightly digests use the assigned session, retaining legacy fallback", () => {
  const reassigned = { ...job, session: "Midday", session_length: 2 };
  assert(crewMessage(reassigned).includes(", Midday + Afternoon."));
  assert(!crewMessage(reassigned).includes(", Morning."));
  assert(
    nightlyMessage(job.visit_date, [reassigned]).includes(
      "Midday + Afternoon · House cleaning",
    ),
  );
  assert(crewMessage({ ...job, session: null }).includes("Time to confirm"));
  assert(crewMessage(job).includes(", Morning."));
  assert(crewMessage({ ...job, session: "Evening" }).includes("Evening (old)"));
  const ordered = nightlyMessage(job.visit_date, [{
    ...job,
    id: "late",
    session: "Afternoon",
  }, { ...job, id: "early", session: "Morning", session_length: 2 }]);
  assert(ordered.indexOf("Morning + Midday") < ordered.indexOf("\nAfternoon"));
});
Deno.test("Vancouver 7pm and next-day arithmetic follow timezone rules and year rollover", () => {
  assert(vancouverParts(new Date("2026-12-04T03:00:00Z")).hour === 19);
  assert(vancouverParts(new Date("2026-07-04T02:00:00Z")).hour === 19);
  assert(nextDate("2026-12-31") === "2027-01-01");
});
Deno.test("both crew senders reject unauthenticated and non-admin JWTs", async () => {
  for (const fn of [single, nightly]) {
    database();
    assert((await fn(request({}, false))).status === 403);
    database("customer");
    assert((await fn(request({}))).status === 403);
  }
});
Deno.test("preview, changed preview, send, retry: one provider call and logged booking timestamp", async () => {
  const { updates, logs } = database();
  let sends = 0;
  const original = globalThis.fetch;
  globalThis.fetch = (() => {
    sends++;
    return Promise.resolve(
      new Response(JSON.stringify({ sid: "SM_mock" }), { status: 201 }),
    );
  }) as typeof fetch;
  for (
    const name of ["TWILIO_ACCOUNT_SID", "TWILIO_AUTH_TOKEN", "TWILIO_FROM"]
  ) Deno.env.set(name, "mock-only");
  try {
    const preview =
      await (await single(request({ action: "preview", booking_id: job.id })))
        .json();
    assert(sends === 0);
    assert(preview.message === crewMessage(job));
    const stale = await single(
      request({ action: "send", booking_id: job.id, fingerprint: "stale" }),
    );
    assert(stale.status === 409);
    assert(sends === 0);
    const payload = {
      action: "send",
      booking_id: job.id,
      fingerprint: preview.fingerprint,
      request_id: "00000000-0000-4000-8000-000000000002",
    };
    assert((await single(request(payload))).status === 200);
    assert((await single(request(payload))).status === 200);
    assert(sends === 1);
    assert(updates.length === 2 && !!updates[0].crew_notified_at);
    assert([...logs.values()][0].state === "sent");
  } finally {
    globalThis.fetch = original;
  }
});
Deno.test("failed Twilio call never marks booking as notified", async () => {
  const { updates } = database();
  const original = globalThis.fetch;
  globalThis.fetch =
    (() =>
      Promise.resolve(new Response("{}", { status: 401 }))) as typeof fetch;
  try {
    const hash = await fingerprint(crewMessage(job), lead.phone, lead.id);
    const response = await single(
      request({
        action: "send",
        booking_id: job.id,
        fingerprint: hash,
        request_id: "00000000-0000-4000-8000-000000000003",
      }),
    );
    assert(response.status === 500);
    assert(updates.length === 0);
  } finally {
    globalThis.fetch = original;
  }
});
Deno.test("booking rejects unavailable snapshot and atomic race without sending", async () => {
  const payload = {
    kind: "booking",
    div: "house-cleaning",
    sub: "regular-cleaning",
    name: "Test",
    email: "test@example.com",
    phone: "+16045550100",
    items: [{ svcName: "Cleaning" }],
    date: job.visit_date,
    time: "Morning",
    total: 100,
  };
  const { db } = database();
  db.rpc = async (name: string, args: any) => {
    assert(name === "public_session_availability");
    assert(args.p_service === "house-cleaning/regular-cleaning");
    return { data: [{ session: "Morning", available: false }] };
  };
  let response = await bookingHandler(request(payload));
  assert(response.status === 409);
  assert(
    (await response.json()).error ===
      "That time is no longer available. Please choose another.",
  );
  db.rpc = async () => ({ data: [{ session: "Morning", available: true }] });
  response = await bookingHandler(request(payload));
  assert(response.status === 409);
  assert(
    (await response.json()).error ===
      "That time is no longer available. Please choose another.",
  );
});
Deno.test("nightly sender accepts only scheduler admin at 7pm and deduplicates daily digest", async () => {
  database();
  Deno.env.set("CREW_SCHEDULER_USER_ID", "other");
  assert((await nightly(request({}))).status === 403);
  Deno.env.set("CREW_SCHEDULER_USER_ID", "scheduler");
  const RealDate = globalThis.Date, originalFetch = globalThis.fetch;
  let sends = 0;
  // Freeze clock at Vancouver 7pm on Dec 2, so next day's date is Dec 3.
  globalThis.Date = class extends RealDate {
    constructor(value?: any) {
      super(value ?? "2026-12-03T03:00:00Z");
    }
  } as DateConstructor;
  globalThis.fetch = ((_url: any, init: any) => {
    sends++;
    const body = new URLSearchParams(init.body).get("Body")!;
    assert(body.includes("Morning · House cleaning · Port Coquitlam"));
    assert(!body.includes("123 Test St"));
    return Promise.resolve(
      new Response(JSON.stringify({ sid: "SM_nightly" }), { status: 201 }),
    );
  }) as typeof fetch;
  try {
    const first = await nightly(request({}));
    assert(first.status === 200);
    assert((await first.json()).date === job.visit_date);
    assert((await nightly(request({}))).status === 200);
    assert(sends === 1);
    globalThis.Date = class extends RealDate {
      constructor(value?: any) {
        super(value ?? "2026-12-03T04:00:00Z");
      }
    } as DateConstructor;
    assert((await (await nightly(request({}))).json()).skipped === true);
    assert(sends === 1);
  } finally {
    globalThis.Date = RealDate;
    globalThis.fetch = originalFetch;
  }
});
