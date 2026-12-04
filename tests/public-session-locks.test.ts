import { test } from 'node:test';
import assert from 'node:assert/strict';
import { PUBLIC_SESSIONS, windowSession, vancouverToday } from '../src/lib/public-sessions.ts';

test('three public sessions and turnover mapping preserve historical Early reads', () => {
 assert.deepEqual(PUBLIC_SESSIONS, ['Morning','Midday','Afternoon']);
 assert.equal(windowSession('Standard Turnover'),'Midday');
 assert.equal(windowSession('Late Turnover'),'Afternoon');
 assert.equal(windowSession('Early Turnover'),'Morning');
 assert.equal(windowSession('Evening'),null);

});
test('public calendar uses Vancouver today across midnight and daylight saving', () => {
 assert.equal(vancouverToday(new Date('2025-12-04T07:59:00Z')),'2025-12-03');
 assert.equal(vancouverToday(new Date('2025-12-04T08:00:00Z')),'2025-12-04');
 assert.equal(vancouverToday(new Date('2026-07-04T06:59:00Z')),'2026-07-03');
});
test('RPC is service scoped and strips unexpected private response fields', async()=>{
 const oldFetch=globalThis.fetch;
 (globalThis as any).location={hostname:'livoland.com'};
 const {getAvailability}=await import('../src/lib/api.ts');
 globalThis.fetch=(async(url,opts)=>{
  assert(String(url).endsWith('/rpc/public_session_availability'));
  assert.deepEqual(JSON.parse(String(opts?.body)),{p_service:'house-cleaning/regular-cleaning',p_from:'2026-12-17',p_to:'2026-12-17'});
  return new Response(JSON.stringify([{date:'2026-12-17',session:'Midday',available:false,internal_note:'Private',team_id:'Secret',count:8}]));
 }) as typeof fetch;
 try {assert.deepEqual(await getAvailability('house-cleaning/regular-cleaning','2026-12-17','2026-12-17'),[{date:'2026-12-17',session:'Midday',available:false}]);}
 finally {globalThis.fetch=oldFetch;delete (globalThis as any).location;}
});

