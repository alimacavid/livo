// Execute the review-only migration in isolated Postgres WASM, never live Supabase.
// LIVO_PGLITE_MODULE points at a separately installed @electric-sql/pglite@0.6.1.
const assert=require('node:assert/strict'),fs=require('node:fs');
(async()=>{
 const {PGlite}=await import(process.env.LIVO_PGLITE_MODULE||'@electric-sql/pglite');
 const db=new PGlite();
 await db.exec(`create role anon;create role authenticated;create role service_role;
 create schema auth;create schema private;
 create function auth.jwt() returns jsonb language sql stable as $$ select coalesce(nullif(current_setting('request.jwt.claims',true),''),'{}')::jsonb $$;
 create table public.admin_services(id text primary key,division text,slug text);
 create table public.session_blocks(date date,scope text,team_id uuid,service_id text,session text,blocked boolean,internal_note text);
 create table public.bookings(id serial primary key,kind text,visit_date date,visit_time text,session text,admin_service_id text,division text,sub_service text);
 insert into public.admin_services values ('house/regular','house','regular'),('junk/pickup','junk','pickup');
 insert into public.bookings(kind,visit_date,visit_time) values ('booking','2020-01-01','Evening');
 create function private.job_service(b public.bookings) returns text language sql as $$ select coalesce(b.admin_service_id,b.division||'/'||b.sub_service) $$;
 `);
 const model=fs.readFileSync('supabase/migrations/20261203060617_admin_three_sessions_lengths_lunch.sql','utf8');
 await db.exec(model.match(/create or replace function private\.window_session[\s\S]*?\$\$;/)[0]);
 const existing=(await db.query('select * from bookings')).rows;
 await db.exec(fs.readFileSync('supabase/migrations/20261204094000_public_booking_session_locks.sql','utf8'));
 assert.deepEqual((await db.query('select * from bookings')).rows,existing);
 const today=(await db.query(`select (now() at time zone 'America/Vancouver')::date::text d`)).rows[0].d;
 const day=(await db.query(`select ($1::date+3)::text d`,[today])).rows[0].d;
 const rpc=async(service='house/regular',from=day,to=day)=>(await db.query('select * from public.public_session_availability($1,$2,$3)',[service,from,to])).rows;
 assert.deepEqual((await rpc()).map(r=>r.available),[true,true,true]);
 assert.deepEqual(Object.keys((await rpc())[0]),['date','session','available']);
 await db.query(`insert into session_blocks values ($1,'all',null,null,'Morning',true,'Secret note'),($1,'service:house/regular',null,'house/regular','Midday',true,'Secret service note'),($1,'team-only','00000000-0000-4000-8000-000000000001',null,'Afternoon',true,'Team note')`,[day]);
 assert.deepEqual((await rpc()).map(r=>r.available),[false,false,true]);
 assert.deepEqual((await rpc('junk/pickup')).map(r=>r.available),[false,true,true]);
 assert.equal((await rpc('house/regular','2020-01-01','2020-01-01')).every(r=>!r.available),true);
 assert.equal((await rpc('house/regular',today,(await db.query(`select ($1::date+61)::text d`,[today])).rows[0].d)).length,186);
 await assert.rejects(rpc('house/regular',today,(await db.query(`select ($1::date+62)::text d`,[today])).rows[0].d),/62 days/);
 await assert.rejects(rpc('missing'),/valid service/);await assert.rejects(rpc('house/regular',day,today),/62 days/);
 const insert=async(time='Midday',service='house/regular',session=null)=>db.query(`insert into bookings(kind,visit_date,visit_time,session,admin_service_id,division,sub_service) values ('booking',$1,$2,$3,$4,'house','regular')`,[day,time,session,service]);
 // Service-role Edge inserts have no admin app claim and must be guarded too.
 await db.exec(`grant insert on bookings to service_role,anon;grant usage on sequence bookings_id_seq to service_role,anon;set role service_role;`);
 await assert.rejects(insert(),/That time is no longer available/);await db.exec('reset role');
 await db.exec('set role anon');await assert.rejects(insert(),/That time is no longer available/);await db.exec('reset role');
 await assert.rejects(insert(),/That time is no longer available\. Please choose another\./);
 await assert.rejects(insert('Standard Turnover'),/That time is no longer available/);
 await assert.rejects(insert('Morning'),/That time is no longer available/);
 await assert.rejects(insert('Midday','junk/pickup'),/That time is no longer available/);
 await assert.rejects(insert('Afternoon','house/regular','Midday'),/That time is no longer available/);
 await assert.rejects(insert('Afternoon','junk/pickup'),/That time is no longer available/);
 await insert('Afternoon');await assert.rejects(insert('Evening'),/That time is no longer available/);
 await db.exec(`set request.jwt.claims='{"app_metadata":{"role":"admin"}}';`);await insert('Midday');
 await db.exec(`set request.jwt.claims='{}';`);
 const before=(await db.query('select count(*)::int n from bookings')).rows[0].n;
 // Unlock through the same stored state used by the RPC and insert guard.
 await db.query(`update session_blocks set blocked=false where date=$1 and scope in ('all','service:house/regular')`,[day]);
 assert((await rpc()).every(r=>r.available));await insert();
 assert.equal((await db.query('select count(*)::int n from bookings')).rows[0].n,before+1);
 await db.exec('set role anon');assert.equal((await rpc()).length,3);await assert.rejects(db.query('select internal_note from session_blocks'),/permission denied/);await db.exec('reset role');
 await db.exec('set role authenticated');assert.equal((await rpc()).length,3);await db.exec('reset role');
 const f=(await db.query(`select prosecdef,proconfig from pg_proc where oid='public.public_session_availability(text,date,date)'::regprocedure`)).rows[0];assert.equal(f.prosecdef,true);assert(f.proconfig.some(s=>s.startsWith('search_path=')));
 await db.close();console.log('PASS: real local Postgres migration, RPC privacy/grants/range/past dates, all/service/team scope, turnover, forced insert rejection, admin bypass, unlock and unchanged rows.');
})().catch(e=>{console.error(e);process.exit(1)});
