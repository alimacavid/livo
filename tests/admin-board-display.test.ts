import test from 'node:test';
import assert from 'node:assert/strict';
import {displaySessions,serviceMissing,matchesServiceFilter,monthDates,shiftMonth} from '../src/lib/admin/board-display.ts';
import {occupiedSessions} from '../src/lib/admin/roster-model.ts';
const catalog:any=[{id:'house-cleaning/regular-cleaning',division:'house-cleaning',slug:'regular-cleaning',name:'House'}];
test('null service ID booking remains visible in Midday and every service filter without changing capacity data',()=>{
 const job:any={id:'67560f6d-fixture',kind:'booking',status:'confirmed',visit_date:'2026-12-17',visit_time:'Midday',session:null,session_length:1,admin_service_id:null,division:'house-cleaning',sub_service:'regular-cleaning'};
 const before=JSON.stringify(job);
 assert(serviceMissing(job,catalog));
 assert.deepEqual(displaySessions(job),['Midday']);
 assert(matchesServiceFilter(job,'junk-removal/single-item-pickup',catalog));
 assert(monthDates('2026-12-04').includes(job.visit_date));
 assert.deepEqual(occupiedSessions(job),[]);
 assert.equal(JSON.stringify(job),before);
});
test('valid service filters remain useful; unknown service IDs and malformed spans remain visible',()=>{
 const job:any={admin_service_id:'house-cleaning/regular-cleaning',session:'Afternoon',session_length:3,visit_time:'Afternoon'};
 assert(!serviceMissing(job,catalog));assert(!matchesServiceFilter(job,'other',catalog));
 assert.deepEqual(displaySessions(job),['Afternoon']);
 assert(serviceMissing({...job,admin_service_id:'retired'},catalog));
 assert(matchesServiceFilter({...job,admin_service_id:'retired'},'other',catalog));
 assert.deepEqual(displaySessions({...job,session:'Evening',visit_time:'Evening'}),[]);
});
test('month grid covers whole weeks and navigation handles year boundaries',()=>{
 const dates=monthDates('2026-12-17');
 assert.equal(dates.length,42);assert.equal(dates[0],'2026-11-30');assert.equal(dates[41],'2027-01-10');
 assert.equal(shiftMonth('2026-12-31',1),'2027-01-01');assert.equal(shiftMonth('2027-01-31',-1),'2026-12-01');
});
