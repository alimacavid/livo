// In-memory Postgres only. Never connects to Supabase.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { PGlite } = require(
  process.env.LIVO_PGLITE_MODULE ||
    "../validation/sql-runtime/node_modules/@electric-sql/pglite",
);
(async () => {
  const db = new PGlite();
  await db.exec(
    `create role authenticated; create role anon; create schema auth; create function auth.jwt() returns jsonb language sql stable as $$select current_setting('request.jwt.claims',true)::jsonb$$; grant usage on schema auth to authenticated,anon; grant execute on function auth.jwt() to authenticated,anon; create table public.bookings(id integer primary key,status text); alter table public.bookings enable row level security; grant select on public.bookings to authenticated; create policy admin_select on public.bookings for select to authenticated using ((select auth.jwt()->'app_metadata'->>'role')='admin'); insert into public.bookings values(1,'cancelled'),(2,'pending'),(3,'cancelled');`,
  );
  await db.exec(
    fs.readFileSync(
      "supabase/migrations/20261201074646_admin_bookings_delete.sql",
      "utf8",
    ),
  );
  await db.exec(
    `set role authenticated; set request.jwt.claims='{"app_metadata":{"role":"crew"},"user_metadata":{"role":"admin"}}';`,
  );
  assert.equal(
    (await db.query("delete from bookings where id=1 returning id")).rows
      .length,
    0,
  );
  await db.exec(`set request.jwt.claims='{"app_metadata":{"role":"admin"}}';`);
  assert.equal(
    (await db.query("delete from bookings where id=2 returning id")).rows
      .length,
    0,
  );
  assert.deepEqual(
    (await db.query("delete from bookings where id=1 returning id")).rows,
    [{ id: 1 }],
  );
  await db.exec("reset role; set role anon");
  await assert.rejects(db.query("delete from bookings where id=3"));
  await db.exec("reset role");
  assert.deepEqual(
    (await db.query("select id from bookings order by id")).rows,
    [{ id: 2 }, { id: 3 }],
  );
  await db.close();
  console.log(
    "PASS local SQL: admin deletes cancelled only; non-admin/user_metadata spoof and anon cannot delete",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
