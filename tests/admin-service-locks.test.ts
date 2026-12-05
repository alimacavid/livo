import {lockScopeServices,lockScopeIncludes} from '../src/lib/admin/lock-scope.ts';
import test from 'node:test';
import assert from 'node:assert/strict';
import {bookingSessionState} from '../src/lib/admin/new-booking-sessions.ts';
import {teamBlocked,eligibleTeam} from '../src/lib/admin/roster-model.ts';
const date='2026-12-17',junk='junk/job',house='house/job';
const state=():any=>({people:[{id:'p',name:'Lead',role:'Lead',active:true,skills:['all']}],teams:[],daily:[{date,team_id:'a',lead_id:'p'}],members:[{date,team_id:'a',person_id:'p'}],skills:[{id:'all',name:'All',services:[junk,house]}],blocks:[],service_lengths:{[house]:2}});
test('service-only lock does not close another service; private note stays in admin availability',()=>{
 const s=state();s.blocks=[{date,scope:'service:'+junk,service_id:junk,team_id:null,session:'Morning',blocked:true,internal_note:'Private equipment note'}];
 assert.deepEqual(bookingSessionState(s,[],date,junk,'Morning'),{available:false,label:'Locked',note:'Private equipment note'});
 assert(bookingSessionState(s,[],date,house,'Morning').available);
 assert(!teamBlocked(s,date,'a','Morning',house));assert(teamBlocked(s,date,'a','Morning',junk));
 assert(!eligibleTeam(s,s.daily[0],'Morning',junk,[]));assert(eligibleTeam(s,s.daily[0],'Morning',house,[]));
});
test('global locks override service-only unlock and all occupied sessions are checked',()=>{
 const s=state();s.blocks=[{date,scope:'all',team_id:null,session:'Midday',blocked:true,internal_note:'Private lunch cover'},{date,scope:'service:'+house,service_id:house,team_id:null,session:'Midday',blocked:false,internal_note:'Old note'}];
 assert.equal(bookingSessionState(s,[],date,house,'Morning').note,'Private lunch cover');
 assert.equal(bookingSessionState(s,[],date,junk,'Midday').available,false);
 s.blocks[0].blocked=false;assert(bookingSessionState(s,[],date,house,'Morning').available);
});
test('unscoped legacy blocks and fully locked per-team sessions retain their notes',()=>{
 const s=state();s.blocks=[{date,scope:'a',team_id:'a',session:'Morning',blocked:true,internal_note:'Private team note'}];
 assert.equal(bookingSessionState(s,[],date,junk,'Morning').note,'Private team note');
 s.daily=[];s.blocks=[{date,scope:'all',team_id:null,session:'Morning',blocked:true,internal_note:'No roster'}];
 assert.equal(bookingSessionState(s,[],date,junk,'Morning').available,false);
});

test('service groups expand to canonical services, leaving other groups separate',()=>{
 const catalog:any=[{id:'junk/one',division:'junk'},{id:'junk/load',division:'junk'},{id:'house/job',division:'house'}];
 assert.deepEqual(lockScopeServices('division:junk',catalog),['junk/one','junk/load']);
 assert(lockScopeIncludes('division:junk','junk/load',catalog));assert(!lockScopeIncludes('division:junk','house/job',catalog));
 assert(lockScopeIncludes('division:junk',null,catalog));assert.deepEqual(lockScopeServices('house/job',catalog),['house/job']);
});
