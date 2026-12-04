import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingEditIdentity} from '../src/lib/admin/booking-edit.ts';
import {autoDayPlan} from '../src/lib/admin/auto-day-plan.ts';
const date='2026-12-17';
const catalog:any=[{id:'junk/job',name:'Junk',division:'junk',slug:'job'}];
const state=():any=>({people:[{id:'lead',name:'Lead',role:'Lead',active:true,skills:['junk','driver']}],teams:[],daily:[],members:[],blocks:[],skills:[{id:'junk',name:'Junk',services:['junk/job']},{id:'driver',name:'Driver',services:[]}],needs:{'junk/job':{crew_size:2,required_skills:['junk','driver'],equipment_notes:'Sprinter'}},service_lengths:{'junk/job':1}});
const job=(id:string,session='Morning'):any=>({id,kind:'booking',status:'confirmed',visit_date:date,session,visit_time:session,session_length:1,admin_service_id:'junk/job',team_id:null});
test('booking edits reject past dates and absent/unknown service; null legacy ID can be resolved explicitly',()=>{
 const now=new Date('2026-12-04T12:00:00Z');
 assert.deepEqual(bookingEditIdentity(date,'junk/job',catalog,now),{visit_date:date,admin_service_id:'junk/job'});
 assert.throws(()=>bookingEditIdentity('2026-12-03','junk/job',catalog,now),/today or a later date/);
 assert.throws(()=>bookingEditIdentity(date,'',catalog,now),/Choose a service/);
 assert.throws(()=>bookingEditIdentity(date,'unknown',catalog,now),/Choose a service/);
});
test('day suggestion is pure, reuses a proposed team across free sessions and keeps crew size advisory',()=>{
 const s=state(),jobs=[job('a'),job('b','Afternoon')],before=JSON.stringify([s,jobs]);
 const plan=autoDayPlan(s,jobs,date,catalog);
 assert.equal(JSON.stringify([s,jobs]),before);
 assert.equal(plan.suggestions.length,2);assert.equal(plan.suggestions[0].isNew,true);assert.equal(plan.suggestions[1].isNew,false);
 assert.equal(plan.suggestions[0].teamId,plan.suggestions[1].teamId);
 assert.equal(plan.suggestions[0].warning,'1 more person recommended');assert.deepEqual(plan.unresolved,[]);
});
test('Driver and Lead are hard requirements; no people are taken from another dated team',()=>{
 const s=state();s.people[0].skills=['junk'];
 assert(autoDayPlan(s,[job('a')],date,catalog).unresolved[0].reason.includes('Driver missing'));
 s.people[0].skills.push('driver');s.people[0].role='Crew';
 assert(autoDayPlan(s,[job('a')],date,catalog).unresolved[0].reason.includes('Lead missing'));
 s.people[0].role='Lead';s.members=[{date,team_id:'other',person_id:'lead'}];
 assert.equal(autoDayPlan(s,[job('a')],date,catalog).suggestions.length,0);
});
test('locks, consecutive lengths and collisions prevent assignments, with existing jobs preserved',()=>{
 const s=state();s.blocks=[{date,team_id:null,session:'Morning',blocked:true}];
 assert.equal(autoDayPlan(s,[job('a')],date,catalog).suggestions.length,0);
 s.blocks=[];s.service_lengths['junk/job']=2;
 assert.equal(autoDayPlan(s,[job('a','Afternoon')],date,catalog).suggestions.length,0);
 const plan=autoDayPlan(s,[job('a'),job('b')],date,catalog);
 assert.equal(plan.suggestions.length,1);assert.equal(plan.unresolved.length,1);
});
