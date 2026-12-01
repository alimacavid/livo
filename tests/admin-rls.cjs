const fs = require("fs");
const assert = require("node:assert/strict");
(async () => {
  const { PGlite } = await import(
    "../validation/sql-runtime/node_modules/@electric-sql/pglite/dist/index.js"
  );
  const db = new PGlite();
  await db.exec(`create role anon;create role authenticated;create schema auth;
 create function auth.jwt() returns jsonb language sql stable as $$select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb$$;
 grant usage on schema auth to authenticated,anon;
 create table public.customers(id uuid primary key default gen_random_uuid(),phone text unique);
 create table public.places(id uuid primary key default gen_random_uuid(),customer_id uuid references customers(id));
 create table public.bookings(id uuid primary key default gen_random_uuid(),customer_phone text,visit_date date,status text default 'pending',kind text default 'booking');
 alter table bookings enable row level security;alter table customers enable row level security;alter table places enable row level security;
 insert into customers(phone) values('+16045550100');insert into places(customer_id) select id from customers;
 insert into bookings(customer_phone,visit_date) values('+16045550100','2026-11-28');`);
  const files = fs
    .readdirSync("supabase/migrations")
    .filter((f) => f.includes("admin_phase1"))
    .sort();
  for (const file of files)
    await db.exec(fs.readFileSync("supabase/migrations/" + file, "utf8"));
  await db.exec(
    fs.readFileSync("supabase/seeds/admin_phase1_staff_examples.sql", "utf8"),
  );
  await db.exec(
    `set role authenticated;set request.jwt.claims='{"app_metadata":{"role":"admin"}}';`,
  );
  assert.equal((await db.query("select * from staff")).rows.length, 3);
  assert.equal((await db.query("select * from customers")).rows.length, 1);
  const inserted = await db.query(
    "insert into bookings(customer_phone,visit_date,kind,status,is_paid) values('+16045550102','2026-12-01','booking','confirmed',false) returning id,kind,status",
  );
  assert.equal(inserted.rows[0].kind, "booking");
  assert.equal(inserted.rows[0].status, "confirmed");
  const lead = (await db.query("select id from staff limit 1")).rows[0].id;
  await db.query(
    "update bookings set crew_lead_id=$1,is_paid=true,status=$2 where customer_phone='+16045550100'",
    [lead, "in progress"],
  );
  await db.exec(
    `insert into admin_customer_details(phone,notes,tags) values('+16045550100','Local test',array['Realtor']);`,
  );
  assert.equal(
    (await db.query("select * from bookings where is_paid=true")).rows.length,
    1,
  );
  for (const claims of [
    "{}",
    '{"app_metadata":{"role":"crew"},"user_metadata":{"role":"admin"}}',
  ]) {
    await db.query(`select set_config('request.jwt.claims',$1,false)`, [
      claims,
    ]);
    for (const table of [
      "staff",
      "admin_customer_details",
      "bookings",
      "customers",
      "places",
    ])
      assert.equal(
        (await db.query("select * from " + table)).rows.length,
        0,
        table + " leaked rows",
      );
    await assert.rejects(
      db.exec(
        `insert into staff(name,phone,role) values('Denied','+16045550199','crew')`,
      ),
    );
    await assert.rejects(
      db.exec(
        "insert into bookings(customer_phone,visit_date,kind,status) values('+16045550199','2026-12-01','booking','confirmed')",
      ),
    );
    assert.equal(
      (await db.query(`update bookings set status='cancelled' returning id`))
        .rows.length,
      0,
    );
  }
  await db.exec("reset role;set role anon;");
  await assert.rejects(db.query("select * from staff"));
  await assert.rejects(
    db.exec(
      "insert into bookings(customer_phone,visit_date) values('+16045550199','2026-12-01')",
    ),
  );
  await db.exec("reset role;");
  const enabled = (
    await db.query(
      `select relname,relrowsecurity from pg_class where relname in ('staff','admin_customer_details')`,
    )
  ).rows;
  assert(enabled.every((r) => r.relrowsecurity));
  await db.exec(
    `set role authenticated;set request.jwt.claims='{"app_metadata":{"role":"admin"}}';`,
  );
  await assert.rejects(
    db.exec(
      `insert into staff(name,phone,role) values('Invalid','+16045550199','admin')`,
    ),
  );
  await assert.rejects(
    db.exec(`update admin_customer_details set tags=array['Invalid']`),
  );
  await db.exec(
    `update admin_customer_details set notes='Updated';delete from admin_customer_details;`,
  );
  await db.close();
  console.log(
    "PASS: admin migrations + optional seed in isolated PostgreSQL; admin INSERT, non-admin/anon denial, RLS and constraints",
  );
})().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
