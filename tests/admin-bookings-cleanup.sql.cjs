const fs = require("node:fs"),
  assert = require("node:assert/strict");
(async () => {
  const { PGlite } = await import(process.env.LIVO_PGLITE_MODULE);
  const db = new PGlite();
  await db.exec(`create role authenticated; create role anon; create schema auth;
 create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$;
 grant usage on schema auth to authenticated,anon; grant execute on function auth.jwt() to authenticated,anon;
 create table bookings(id integer,status text,visit_date date); alter table bookings enable row level security;
 grant select on bookings to authenticated;
 create policy admin_select on bookings for select to authenticated using ((select auth.jwt()->'app_metadata'->>'role')='admin');
 insert into bookings select n,status,(now() at time zone 'America/Vancouver')::date + offset_days from (values
 (1,'pending',-1),(2,'confirmed',-1),(3,'completed',-1),(4,'cancelled',-1),(5,'pending',0),(6,'confirmed',1),(7,'cancelled',0),(8,'cancelled',1)) as x(n,status,offset_days);`);
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261201074646_admin_bookings_delete.sql",
      "utf8",
    ),
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261204171129_admin_past_booking_removal.sql",
      "utf8",
    ),
  );
  await db.exec(
    `set role authenticated;set request.jwt.claims='{"app_metadata":{"role":"crew"},"user_metadata":{"role":"admin"}}'`,
  );
  assert.equal(
    (await db.query("delete from bookings returning id")).rows.length,
    0,
  );
  await db.exec(`set request.jwt.claims='{"app_metadata":{"role":"admin"}}'`);
  assert.deepEqual(
    (await db.query("delete from bookings returning id")).rows
      .map((x) => x.id)
      .sort(),
    [1, 2, 3, 4, 7, 8],
  );
  await db.exec("reset role;set role anon");
  await assert.rejects(db.query("delete from bookings"));
  await db.close();
  console.log(
    "PASS isolated RLS: past all statuses, today/future cancelled only; staff, spoofed metadata and anon denied",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
