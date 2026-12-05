import { setClient } from "./support/crew-db.ts";
const assert = (condition: unknown, message = "Assertion failed") => {
  if (!condition) throw new Error(message);
};
Deno.serve = (() => ({})) as any;
const { handleApply } = await import(
  "../supabase/functions/careers-apply/index.ts"
);
const { handleAdminCareers } = await import(
  "../supabase/functions/admin-careers/index.ts"
);
const { handleTeamExport } = await import(
  "../supabase/functions/admin-team-export/index.ts"
);
const { handleCareersMaintenance } = await import(
  "../supabase/functions/careers-maintenance/index.ts"
);
const { careersSms, removeApplication } = await import(
  "../supabase/functions/_shared/careers.ts"
);
const id = "00000000-0000-4000-8000-000000000001",
  person = "00000000-0000-4000-8000-000000000002";
const profile = {
  name: "Sample Applicant",
  phone: "+16045550199",
  email: "test@example.ca",
  city: "Coquitlam",
  skills: ["house"],
  availability: { days: ["Mon"], sessions: ["Morning"] },
  has_vehicle: false,
  has_drivers_license: true,
  note: "",
  consent: true,
};
function mock(
  options: { role?: string; limited?: boolean; removeFail?: boolean } = {},
) {
  const calls: any[] = [],
    tables: any = {
      people: [{
        id: person,
        ...profile,
        role: "Crew",
        status: "applicant",
        source: "careers_page",
        active: false,
      }],
      team_applications: [],
      admin_skills: [{ id: "house", name: "House cleaning" }],
      person_skill_tags: [],
    },
    app = {
      id,
      person_id: person,
      resume_path: person + "/" + id + "/resume.pdf",
      photo_path: null,
      payload_hash: "",
      ready_at: null,
      claimed_skills: ["house"],
    };
  const db = {
    auth: {
      getUser: async () => ({
        data: {
          user: { id: person, app_metadata: { role: options.role || "admin" } },
        },
        error: null,
      }),
    },
    rpc: async (name: string, args: any) => {
      calls.push({ name, args });
      return {
        error: null,
        data: name === "careers_consume_limit"
          ? !options.limited
          : name === "careers_create_draft" || name === "careers_claim_action"
          ? app
          : name === "careers_retention_candidates" ||
              name === "careers_alert_candidates"
          ? []
          : null,
      };
    },
    storage: {
      from: (bucket: string) => ({
        upload: async (path: string) => {
          calls.push({ upload: bucket, path });
          return { error: null };
        },
        remove: async (paths: string[]) => {
          calls.push({ remove: bucket, paths });
          return { error: options.removeFail ? { message: "offline" } : null };
        },
        createSignedUrl: async (path: string, ttl: number) => {
          calls.push({ signed: bucket, path, ttl });
          return {
            data: { signedUrl: "https://example.invalid/private" },
            error: null,
          };
        },
        download: async () => ({ data: new Blob(["photo"]), error: null }),
      }),
    },
    from: (table: string) => {
      let op = "select", payload: any, filters: any[] = [];
      const q: any = {
        select: () => q,
        order: () => q,
        limit: () => q,
        eq: (key: string, value: any) => {
          filters.push([key, value]);
          return q;
        },
        insert: (value: any) => {
          op = "insert";
          payload = value;
          return q;
        },
        update: (value: any) => {
          op = "update";
          payload = value;
          return q;
        },
        delete: () => {
          op = "delete";
          return q;
        },
        range: () => Promise.resolve(result()),
        single: () => Promise.resolve(result(true)),
        maybeSingle: () => Promise.resolve(result(true)),
        then: (resolve: any) => Promise.resolve(result()).then(resolve),
      };
      function result(single = false) {
        calls.push({ table, op, payload, filters });
        if (table === "careers_alert_events") {
          return {
            data: single ? { channel: payload?.channel } : [],
            error: null,
          };
        }
        const rows = (tables[table] || []).filter((row: any) =>
          filters.every(([key, value]) => row[key] === value)
        );
        return { data: single ? rows[0] || null : rows, error: null };
      }
      return q;
    },
  };
  return { db, calls, app, tables };
}
const request = (body: FormData) =>
  new Request("https://functions.invalid/careers-apply", {
    method: "POST",
    headers: {
      Origin: "https://livoland.com",
      "cf-connecting-ip": "192.0.2.1",
    },
    body,
  });
function form(honeypot = false) {
  const form = new FormData();
  form.set("request_id", id);
  form.set("application", JSON.stringify(profile));
  form.set(
    "resume",
    new File(["%PDF-1.7 fixture"], "resume.pdf", { type: "application/pdf" }),
  );
  if (honeypot) form.set("website", "spam");
  return form;
}
Deno.test("careers public origin, honeypot and rate protection stop writes", async () => {
  const m = mock();
  setClient(m.db);
  assert(
    (await handleApply(
      new Request("https://functions.invalid", {
        method: "POST",
        headers: { Origin: "https://evil.invalid" },
      }),
    )).status === 403,
  );
  assert((await handleApply(request(form(true)))).status === 200);
  assert(m.calls.length === 0);
  Deno.env.set("CAREERS_RATE_SALT", "fixture-secret-never-used-live-123456789");
  const limited = mock({ limited: true });
  setClient(limited.db);
  assert((await handleApply(request(form()))).status === 429);
  assert(!limited.calls.some((c) => c.upload));
});
Deno.test("careers acceptance uploads privately and preserves idempotency reference", async () => {
  Deno.env.set("CAREERS_RATE_SALT", "fixture-secret-never-used-live-123456789");
  const m = mock();
  setClient(m.db);
  const oldFetch = globalThis.fetch;
  let messages = 0;
  globalThis.fetch = (() => {
    messages++;
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as any;
  try {
    const response = await handleApply(request(form()));
    assert(response.status === 200, await response.clone().text());
    assert((await response.json()).reference === "00000000");
    assert(m.calls.some((c) => c.upload === "careers-private"));
    assert(m.calls.some((c) => c.name === "careers_complete_upload"));
    assert(
      m.calls.filter((c) =>
        c.table === "careers_alert_events" && c.op === "insert"
      ).length === 2,
    );
    assert(
      messages === 0,
      "Missing fixture alert configuration must never send",
    );
  } finally {
    globalThis.fetch = oldFetch;
  }
});
Deno.test("admin handlers reject absent JWT and signed-in nonadmins before private reads", async () => {
  for (
    const handler of [
      handleAdminCareers,
      handleTeamExport,
      handleCareersMaintenance,
    ]
  ) {
    const m = mock({ role: "crew" });
    setClient(m.db);
    assert(
      (await handler(
        new Request("https://functions.invalid", {
          method: "POST",
          body: "{}",
        }),
      )).status === 403,
    );
    assert(
      (await handler(
        new Request("https://functions.invalid", {
          method: "POST",
          headers: { Authorization: "Bearer fixture" },
          body: "{}",
        }),
      )).status === 403,
    );
    assert(m.calls.length === 0);
  }
});
Deno.test("admin document links expire in five minutes; export excludes applicants by default", async () => {
  const m = mock();
  m.tables.team_applications = [m.app];
  setClient(m.db);
  const response = await handleAdminCareers(
    new Request("https://functions.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({
        application_id: id,
        request_id: person,
        action: "view",
      }),
    }),
  );
  assert(response.status === 200);
  assert(m.calls.some((c) => c.signed === "careers-private" && c.ttl === 300));
  const zip = await handleTeamExport(
    new Request("https://functions.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({ include_applicants: false }),
    }),
  );
  assert(zip.status === 200);
  const text = new TextDecoder().decode(await zip.arrayBuffer());
  assert(text.includes("people.json"));
  assert(!text.includes("Sample Applicant"));
});
Deno.test("a file deletion failure keeps metadata and never completes deletion", async () => {
  const m = mock({ removeFail: true });
  setClient(m.db);
  let failed = false;
  try {
    await removeApplication(m.db, id, person, "rejected");
  } catch {
    failed = true;
  }
  assert(failed);
  assert(!m.calls.some((c) => c.name === "careers_finish_deletion"));
});
Deno.test("careers SMS is a single GSM-safe message of at most 160 characters", () => {
  const sms = careersSms("É".repeat(120) + "😀", "Coquitlam".repeat(20), id);
  assert(sms.length <= 160);
  assert(/^[\x20-\x7e]*$/.test(sms));
  assert(sms.includes("LIVO careers:"));
});

Deno.test("admin approval copies the photo privately before profile completion", async () => {
  const m = mock();
  Object.assign(m.app, {
    photo_path: person + "/" + id + "/photo.jpg",
    promotion_photo_path: person + "/careers-" + id + ".jpg",
  });
  m.tables.team_applications = [m.app];
  setClient(m.db);
  const response = await handleAdminCareers(
    new Request("https://functions.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({
        application_id: id,
        request_id: person,
        action: "approve",
      }),
    }),
  );
  assert(response.status === 200, await response.clone().text());
  const upload = m.calls.findIndex((c) => c.upload === "admin-people-photos"),
    finish = m.calls.findIndex((c) => c.name === "careers_finish_approval");
  assert(upload >= 0 && finish > upload);
  assert(
    m.calls[finish].args.p_photo_path === (m.app as any).promotion_photo_path,
  );
});
Deno.test("admin alerts use the existing sender and SMS remains <=160 chars", async () => {
  const { notifyApplication } = await import(
    "../supabase/functions/_shared/careers.ts"
  );
  for (
    const name of [
      "TWILIO_ACCOUNT_SID",
      "TWILIO_AUTH_TOKEN",
      "TWILIO_FROM",
      "LIVO_ALERT_PHONE",
      "RESEND_API_KEY",
      "RESEND_FROM",
      "LIVO_ALERT_EMAIL",
    ]
  ) Deno.env.set(name, "fixture-only");
  const m = mock(), requests: any[] = [], original = globalThis.fetch;
  globalThis.fetch = ((url: any, init: any) => {
    requests.push({ url: String(url), init });
    return Promise.resolve(new Response("{}", { status: 200 }));
  }) as any;
  try {
    await notifyApplication(m.db, m.app, profile);
    assert(requests.length === 2);
    const sms = new URLSearchParams(requests[0].init.body);
    assert(sms.get("From") === "fixture-only");
    assert(sms.get("Body")!.length <= 160);
    assert(requests[1].url === "https://api.resend.com/emails");
    assert(
      m.calls.filter((c) => c.op === "update" && c.payload.state === "sent")
        .length === 2,
    );
  } finally {
    globalThis.fetch = original;
    for (
      const name of [
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_FROM",
        "LIVO_ALERT_PHONE",
        "RESEND_API_KEY",
        "RESEND_FROM",
        "LIVO_ALERT_EMAIL",
      ]
    ) Deno.env.delete(name);
  }
});

Deno.test("careers validates start dates before any write and forwards a valid date", async () => {
  const { careersToday, careersDatePlus } = await import(
    "../supabase/functions/_shared/careers-start.ts"
  );
  Deno.env.set("CAREERS_RATE_SALT", "fixture-secret-never-used-live-123456789");
  const m = mock();
  setClient(m.db);
  const invalid = form();
  invalid.set(
    "application",
    JSON.stringify({ ...profile, available_from: "2027-02-31" }),
  );
  assert((await handleApply(request(invalid))).status === 400);
  assert(m.calls.length === 0);
  const date = careersDatePlus(careersToday(), 14), valid = form();
  valid.set(
    "application",
    JSON.stringify({ ...profile, available_from: date }),
  );
  const response = await handleApply(request(valid));
  assert(response.status === 200, await response.clone().text());
  assert(
    m.calls.find((c) => c.name === "careers_create_draft").args.p_profile
      .available_from === date,
  );
});

Deno.test("VORX ZIP preserves the person ID and available_from date", async () => {
  const m = mock();
  m.tables.people[0].status = "staff";
  m.tables.people[0].available_from = "2027-01-04";
  setClient(m.db);
  const response = await handleTeamExport(
    new Request("https://functions.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({ include_applicants: false }),
    }),
  );
  const zip = new TextDecoder().decode(await response.arrayBuffer());
  assert(zip.includes(person));
  assert(zip.includes('"available_from": "2027-01-04"'));
  assert(zip.includes("available_from"));
});

Deno.test("worker-shift validation accepts evening/overnight, rejects booking Midday and unanswered toggles", async () => {
  Deno.env.set("CAREERS_RATE_SALT", "fixture-secret-never-used-live-123456789");
  for (
    const change of [
      { availability: { days: ["Mon"], sessions: ["Midday"] } },
      { has_vehicle: null },
      { has_drivers_license: null },
    ]
  ) {
    const m = mock();
    setClient(m.db);
    const input = form();
    input.set("application", JSON.stringify({ ...profile, ...change }));
    assert((await handleApply(request(input))).status === 400);
    assert(m.calls.length === 0);
  }
  const m = mock();
  setClient(m.db);
  const input = form();
  input.set(
    "application",
    JSON.stringify({
      ...profile,
      availability: {
        days: ["Mon"],
        sessions: ["Morning", "Afternoon", "Evening", "Overnight"],
      },
      has_vehicle: false,
      has_drivers_license: false,
    }),
  );
  assert((await handleApply(request(input))).status === 200);
  assert(
    m.calls.find((c) => c.name === "careers_create_draft").args.p_profile
      .availability.sessions.length === 4,
  );
});
Deno.test("VORX export includes worker hours and maps old Midday to Afternoon", async () => {
  const m = mock();
  m.tables.people[0].status = "staff";
  m.tables.people[0].availability = {
    days: ["Mon"],
    sessions: ["Morning", "Midday", "Afternoon"],
  };
  setClient(m.db);
  const response = await handleTeamExport(
    new Request("https://functions.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture" },
      body: JSON.stringify({ include_applicants: false }),
    }),
  );
  const zip = new TextDecoder().decode(await response.arrayBuffer());
  assert(zip.includes("worker_shift_hours"));
  assert(zip.includes("10 pm–6 am"));
  assert(!zip.includes("Midday"));
  assert(zip.includes(person));
});
