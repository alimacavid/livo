// Deno integration test: all HTTP is mocked; no real database or SMS calls.
import {
  assert,
  assertEquals,
} from "https://deno.land/std@0.224.0/assert/mod.ts";
const originalServe = Deno.serve;
Deno.serve = (() => ({})) as unknown as typeof Deno.serve;
const { handleAdminTexts } = await import(
  "../supabase/functions/admin-texts/index.ts"
);
Deno.serve = originalServe;
const actor = "00000000-0000-4000-8000-000000000001",
  person = "00000000-0000-4000-8000-000000000002";
Deno.test("admin-texts resolves saved contacts, logs provider outcomes, imports history without rewriting attribution, rejects non-admin and unsafe cursors", async () => {
  const oldFetch = globalThis.fetch;
  let role = "admin", providerCalls = 0, providerFail = false;
  const writes: any[] = [];
  for (
    const [key, value] of Object.entries({
      SUPABASE_URL: "https://db-fixture.invalid",
      SUPABASE_SERVICE_ROLE_KEY: "fixture-service-key",
      TWILIO_ACCOUNT_SID: "ACfixture",
      TWILIO_AUTH_TOKEN: "fixture-not-a-real-secret",
      TWILIO_FROM: "+16045550100",
    })
  ) Deno.env.set(key, value);
  globalThis.fetch = async (input, init) => {
    const request = new Request(input, init),
      url = new URL(request.url),
      body = request.method === "GET"
        ? null
        : await request.clone().json().catch(() => null);
    const json = (value: unknown, status = 200) =>
      Promise.resolve(
        new Response(JSON.stringify(value), {
          status,
          headers: { "Content-Type": "application/json" },
        }),
      );
    if (url.hostname === "db-fixture.invalid") {
      if (url.pathname === "/auth/v1/user") {
        return json({ id: actor, app_metadata: { role } });
      }
      if (url.pathname === "/rest/v1/people") {
        return json(
          url.searchParams.has("id")
            ? {
              id: person,
              name: "Saved Crew",
              phone: "+16045550101",
              status: "staff",
            }
            : [{ id: person, name: "Saved Crew", phone: "+16045550101" }],
        );
      }
      if (
        url.pathname === "/rest/v1/customers" ||
        url.pathname === "/rest/v1/bookings"
      ) return json([]);
      if (url.pathname === "/rest/v1/rpc/admin_reserve_texts") {
        writes.push(body);
        return json({
          created: true,
          messages: body.p_recipients.map((r: any) => ({
            ...r,
            id: "00000000-0000-4000-8000-000000000009",
            status: "pending",
            body: body.p_body,
          })),
        });
      }
      if (url.pathname === "/rest/v1/rpc/admin_finish_text") {
        assert(body.p_id);
        writes.push(body.p_patch);
        return json(null);
      }
      if (url.pathname === "/rest/v1/rpc/admin_import_texts") {
        writes.push(body);
        return json(null);
      }
    }
    if (url.hostname === "api.twilio.com") {
      providerCalls++;
      if (request.method === "POST") {
        const payload = new URLSearchParams(await request.text());
        assertEquals(payload.get("To"), "+16045550101");
        assertEquals(payload.get("From"), "+16045550100");
        return providerFail
          ? json({ code: 21610, message: "Blocked recipient" }, 400)
          : json({ sid: "SMfixture", status: "queued" }, 201);
      }
      assertEquals(url.searchParams.get("From"), "+16045550100");
      return json({
        messages: [{
          sid: "SMhistoric",
          from: "+16045550100",
          to: "+16045550101",
          direction: "outbound-api",
          body: "Automatic text",
          status: "delivered",
          date_created: "2026-12-01T20:00Z",
          date_sent: "2026-12-01T20:00Z",
        }, {
          sid: "SMinbound",
          from: "+16045550101",
          to: "+16045550100",
          direction: "inbound",
          body: "STOP",
          status: "received",
        }],
        next_page_uri: null,
      });
    }
    throw new Error("Unexpected HTTP request: " + url.origin + url.pathname);
  };
  const req = (body: any) =>
    new Request("https://edge-fixture.invalid", {
      method: "POST",
      headers: { Authorization: "Bearer fixture-user-token" },
      body: JSON.stringify(body),
    });
  const input = {
    action: "send",
    request_id: "00000000-0000-4000-8000-000000000003",
    body: "Fixture test",
    recipients: [{
      type: "crew",
      person_id: person,
      phone: "+16045550101",
      name: "Untrusted display name",
    }],
  };
  try {
    assertEquals((await handleAdminTexts(req(input))).status, 200);
    assertEquals(providerCalls, 1);
    assertEquals(writes[0].p_recipients[0].name, "Saved Crew");
    assertEquals(writes[1].status, "sent");
    assertEquals(writes[1].twilio_sid, "SMfixture");
    providerFail = true;
    assertEquals((await handleAdminTexts(req(input))).status, 200);
    assertEquals(writes.at(-1).status, "failed");
    assert(String(writes.at(-1).error).includes("21610"));
    const before = providerCalls;
    assertEquals(
      (await handleAdminTexts(
        req({
          ...input,
          recipients: [{ ...input.recipients[0], phone: "+16045550199" }],
        }),
      )).status,
      400,
    );
    assertEquals(providerCalls, before);
    assertEquals(
      (await handleAdminTexts(req({ action: "history" }))).status,
      200,
    );
    const imported = writes.at(-1).p_rows;
    assertEquals(imported.length, 1);
    assertEquals(imported[0].recipient_name, "Saved Crew");
    assertEquals(imported[0].type, "crew");
    const count = providerCalls;
    assertEquals(
      (await handleAdminTexts(
        req({ action: "history", cursor: "https://evil.example/steal" }),
      )).status,
      400,
    );
    assertEquals(providerCalls, count);
    role = "customer";
    assertEquals((await handleAdminTexts(req(input))).status, 403);
    assertEquals(providerCalls, count);
  } finally {
    globalThis.fetch = oldFetch;
    for (
      const name of [
        "SUPABASE_URL",
        "SUPABASE_SERVICE_ROLE_KEY",
        "TWILIO_ACCOUNT_SID",
        "TWILIO_AUTH_TOKEN",
        "TWILIO_FROM",
      ]
    ) Deno.env.delete(name);
  }
});
