// Isolated in-memory PostgreSQL only. Never connects to Supabase.
const assert = require("node:assert/strict"), fs = require("node:fs");
const { PGlite } = require(
  process.env.LIVO_PGLITE_MODULE || "@electric-sql/pglite",
);
(async () => {
  const db = new PGlite();
  try {
    await db.exec(
      `create role anon; create role authenticated; create role service_role bypassrls;
 create schema auth; grant usage on schema public,auth to anon,authenticated,service_role;
 create table auth.users(id uuid primary key,raw_app_meta_data jsonb);
 create function auth.jwt() returns jsonb language sql stable as $$select nullif(current_setting('request.jwt.claims',true),'')::jsonb$$;
 create table public.bookings(id uuid primary key);create table public.people(id uuid primary key);create table public.customers(id uuid primary key);
 insert into auth.users values('00000000-0000-4000-8000-000000000001','{"role":"admin"}');`,
    );
    await db.exec(
      fs.readFileSync(
        "supabase/migrations/20261205074231_admin_text_messages.sql",
        "utf8",
      ),
    );
    const sender = "00000000-0000-4000-8000-000000000001",
      request = "00000000-0000-4000-8000-000000000002";
    const recipient = (n) => ({
      name: "Fixture " + n,
      phone: "+160455501" + String(n).padStart(2, "0"),
      type: "customer",
    });
    const reserve = async (id, recipients, body = "Fixture text") =>
      (await db.query(
        "select public.admin_reserve_texts($1::uuid,$2::uuid,$3,$4,$5::jsonb) result",
        [sender, id, body, "custom", JSON.stringify(recipients)],
      )).rows[0].result;
    const first = await reserve(request, [recipient(1)]);
    assert(first.created);
    assert.equal(first.messages.length, 1);
    const duplicate = await reserve(request, [recipient(1)]);
    assert.equal(duplicate.created, false);
    assert.equal(duplicate.messages[0].id, first.messages[0].id);
    await assert.rejects(
      () => reserve(request, [recipient(1)], "Changed body"),
      /already used/,
    );
    await reserve(
      "00000000-0000-4000-8000-000000000003",
      Array.from({ length: 29 }, (_, i) => recipient(i + 2)),
    );
    await assert.rejects(
      () => reserve("00000000-0000-4000-8000-000000000004", [recipient(40)]),
      /30 texts per minute/,
    );
    assert.equal(
      (await db.query("select count(*)::int n from public.text_messages"))
        .rows[0].n,
      30,
    );
    await db.exec(
      'set role authenticated; set request.jwt.claims = \'{"app_metadata":{"role":"admin"}}\';',
    );
    assert.equal(
      (await db.query("select count(*)::int n from public.text_messages"))
        .rows[0].n,
      30,
    );
    await assert.rejects(
      () => reserve("00000000-0000-4000-8000-000000000005", [recipient(50)]),
      /permission denied/,
    );
    await assert.rejects(
      () =>
        db.exec(
          "delete from public.text_messages where id='" + first.messages[0].id +
            "'",
        ),
      /permission denied/,
    );
    await db.exec(
      'set request.jwt.claims = \'{"app_metadata":{"role":"customer"}}\';',
    );
    assert.equal(
      (await db.query("select count(*)::int n from public.text_messages"))
        .rows[0].n,
      0,
    );
    await db.exec("reset role;set role anon;");
    await assert.rejects(
      () => db.query("select * from public.text_messages"),
      /permission denied/,
    );
    await db.exec("reset role;");
    await db.query(
      "update public.text_messages set created_at=clock_timestamp()-interval '61 seconds'",
    );
    assert(
      (await reserve("00000000-0000-4000-8000-000000000006", [recipient(40)]))
        .created,
    );
    const row = {
      recipient_name: "Imported",
      phone: "+16045550199",
      type: "customer",
      body: "Automatic booking text",
      status: "sent",
      twilio_sid: "SMfixture",
      provider_status: "queued",
      created_at: new Date().toISOString(),
      sent_at: new Date().toISOString(),
    };
    await db.query("select public.admin_import_texts($1::jsonb)", [
      JSON.stringify([row]),
    ]);
    await db.query("select public.admin_import_texts($1::jsonb)", [
      JSON.stringify([{
        ...row,
        status: "failed",
        provider_status: "undelivered",
        error: "Twilio 30003",
      }]),
    ]);
    const imports = await db.query(
      "select * from public.text_messages where twilio_sid='SMfixture'",
    );
    assert.equal(imports.rows.length, 1);
    assert.equal(imports.rows[0].status, "failed");
    await db.query(
      "update public.text_messages set source='admin',sent_by=$1,recipient_name='Original admin recipient' where twilio_sid='SMfixture'",
      [sender],
    );
    await db.query("select public.admin_import_texts($1::jsonb)", [
      JSON.stringify([row]),
    ]);
    const preserved = (await db.query(
      "select * from public.text_messages where twilio_sid='SMfixture'",
    )).rows[0];
    assert.equal(preserved.recipient_name, "Original admin recipient");
    assert.equal(preserved.sent_by, sender);
    // A Twilio refresh beating finalization must merge with the reservation,
    // retaining its sending admin and request ID rather than leaving two rows.
    const pending =
      (await reserve("00000000-0000-4000-8000-000000000007", [recipient(41)]))
        .messages[0];
    await db.query("select public.admin_import_texts($1::jsonb)", [
      JSON.stringify([{
        ...row,
        twilio_sid: "SMrace",
        phone: recipient(41).phone,
      }]),
    ]);
    await db.query("select public.admin_finish_text($1::uuid,$2::jsonb)", [
      pending.id,
      JSON.stringify({
        status: "sent",
        twilio_sid: "SMrace",
        provider_status: "queued",
        sent_at: new Date().toISOString(),
      }),
    ]);
    const merged = await db.query(
      "select * from public.text_messages where twilio_sid='SMrace'",
    );
    assert.equal(merged.rows.length, 1);
    assert.equal(merged.rows[0].id, pending.id);
    assert.equal(merged.rows[0].sent_by, sender);
    console.log(
      "PASS isolated PostgreSQL migration: schema/RLS, admin read-only, anon/non-admin denial, service-only RPCs, deduplication, rolling rate limit, history upsert and preserved attribution",
    );
  } finally {
    await db.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
