import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingSessionState as state} from '../src/lib/admin/new-booking-sessions.ts';
const date='2026-12-04';
const roster:any={people:[],teams:[],members:[],blocks:[],daily:[{date,team_id:'a'},{date,team_id:'b'}],service_lengths:{long:2}};
const job=(extra:any={})=>({id:'j',kind:'booking',status:'confirmed',visit_date:date,session:'Morning',session_length:1,team_id:'a',...extra}) as any;
test('bookings consume capacity including unassigned spans; cancelled and legacy Evening do not',()=>{
 assert.equal(state(roster,[job()],date,'short','Morning').available,true);
 assert.equal(state(roster,[job(),job({team_id:null})],date,'short','Morning').label,'Full');
 assert.equal(state(roster,[job({team_id:null,session_length:2}),job({team_id:'b',session:'Midday'})],date,'short','Midday').label,'Full');
 assert.equal(state(roster,[job({status:'cancelled'}),job({session:'Evening'})],date,'short','Morning').available,true);
});
test('global and per-team locks, contiguous lengths and days awaiting rosters',()=>{
 const block=(team_id:string|null,session='Morning')=>({date,team_id,session,blocked:true});
 assert.equal(state({...roster,blocks:[block(null)]},[],date,'short','Morning').label,'Locked');
 assert.equal(state({...roster,blocks:[block('a'),block('b')]},[],date,'short','Morning').label,'Locked');
 assert.equal(state(roster,[job(),job({team_id:'b',session:'Midday'})],date,'long','Morning').label,'Full');
 assert.equal(state(roster,[],date,'long','Afternoon').label,"Doesn't fit");
 assert.equal(state({...roster,daily:[]},[],date,'short','Morning').available,true);
 assert.equal(state({...roster,daily:[],blocks:[block(null)]},[],date,'short','Morning').available,false);
});
