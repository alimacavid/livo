import test from 'node:test';
import assert from 'node:assert/strict';
import {bulkLockPlan,lockPreset,validateLockDates,addLockMonths,lockBatches} from '../src/lib/admin/bulk-lock.ts';
const now=new Date('2026-12-04T20:00:00Z'),catalog:any=[{id:'a'},{id:'b'},{id:'c'}];
const selection:any={from:'2026-12-07',to:'2026-12-20',weekdays:[1,2,3,4,5],sessions:['Morning','Midday'],services:['a','c'],allServices:false,note:'Private'};
test('bulk preview counts selected date/session pairs, services and distinct booked days without changing jobs',()=>{
 const jobs:any=[{kind:'booking',status:'confirmed',visit_date:'2026-12-07'},{kind:'booking',status:'confirmed',visit_date:'2026-12-07'},{kind:'booking',status:'confirmed',visit_date:'2026-12-10'},{kind:'booking',status:'cancelled',visit_date:'2026-12-11'},{kind:'quote',status:'pending',visit_date:'2026-12-09'}],before=JSON.stringify(jobs);
 const plan=bulkLockPlan(selection,jobs,catalog,now);assert.equal(plan.dates.length,10);assert.equal(plan.sessionCount,20);assert.equal(plan.serviceCount,2);assert.equal(plan.bookedDays,2);assert.equal(JSON.stringify(jobs),before);
 assert.equal(bulkLockPlan({...selection,allServices:true},[],catalog,now).serviceCount,3);
});
test('presets clip this week/month to Vancouver today and handle December to January',()=>{
 assert.deepEqual(lockPreset('this-week',now),{from:'2026-12-04',to:'2026-12-06'});
 assert.deepEqual(lockPreset('next-week',now),{from:'2026-12-07',to:'2026-12-13'});
 assert.deepEqual(lockPreset('this-month',now),{from:'2026-12-04',to:'2026-12-31'});
 assert.deepEqual(lockPreset('next-month',now),{from:'2027-01-01',to:'2027-01-31'});
});
test('past dates, invalid ranges, missing targets and ranges over six calendar months are rejected',()=>{
 for(const patch of [{from:'2026-12-03'},{to:'2026-12-06'},{to:'2027-06-08'},{weekdays:[]},{sessions:[]},{services:[]},{from:'2026-02-31'},{weekdays:[6],from:'2026-12-07',to:'2026-12-07'}])assert.throws(()=>bulkLockPlan({...selection,...patch},[],catalog,now));
 assert.doesNotThrow(()=>bulkLockPlan({...selection,to:'2027-06-07'},[],catalog,now));
 assert.equal(addLockMonths('2027-01-31',1),'2027-02-28');
 assert.throws(()=>validateLockDates(['2026-12-04'],new Date('2026-12-05T07:01:00Z')),/Past dates/);
});
test('seven-date batching never drops dates or services',()=>{
 const dates=Array.from({length:17},(_,i)=>String(i)),batches=lockBatches(dates,[null,'a','b']);
 assert.equal(batches.length,9);assert(batches.every(b=>b.dates.length<=7));
 for(const service of [null,'a','b'])assert.deepEqual(batches.filter(b=>b.service===service).flatMap(b=>b.dates),dates);
});
