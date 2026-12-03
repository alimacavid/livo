import test from 'node:test';
import assert from 'node:assert/strict';
import {autoTeam,missingNeeds,crewWarning,eligibleTeam, type Roster, type Person} from '../src/lib/admin/roster-model.ts';
const date='2026-12-04';
const person=(id:string,skills:string[],role:'Lead'|'Crew'='Crew',active=true):Person=>({id,name:id,skills,role,active,phone:'',photo_path:null});
const make=():Roster=>({people:[person('Lead',['junk'],'Lead'),person('Driver',['driver']),person('Other',['house'])],teams:[],daily:[],members:[],blocks:[],skills:[{id:'junk',name:'Junk removal',services:['junk/job']},{id:'driver',name:'Driver',services:[]},{id:'house',name:'House cleaning',services:['house/job']}],needs:{'junk/job':{crew_size:2,required_skills:['junk','driver'],equipment_notes:'Sprinter'}}});
test('suggestion covers service, all required skills, minimum crew and Lead',()=>{
 const state=make(), result=autoTeam(state,date,'junk/job');assert.deepEqual(result.missing,[]);assert.deepEqual(result.people.map(p=>p.id).sort(),['Driver','Lead']);assert.equal(state.members.length,0);
 const team={date,team_id:'team',name:'Team',vehicle:'Sprinter',lead_id:'Lead'};state.daily.push(team);state.members=result.people.map(p=>({date,team_id:'team',person_id:p.id}));assert(eligibleTeam(state,team,'Morning','junk/job',[]));
 state.members=state.members.filter(m=>m.person_id!=='Driver');assert(!eligibleTeam(state,team,'Morning','junk/job',[]));
});
test('off people and people already rostered on the date are excluded',()=>{
 const state=make();state.members.push({date,team_id:'other',person_id:'Driver'});state.people.push(person('OffDriver',['driver'],'Crew',false));const result=autoTeam(state,date,'junk/job');assert(result.missing.some(s=>s==='Driver missing.'));assert(!result.people.some(p=>p.id==='Driver'||p.id==='OffDriver'));
 state.members[0].date='2026-12-03';assert.deepEqual(autoTeam(state,date,'junk/job').missing,[]);
});
test('reports exact crew deficit and Lead/skill gaps',()=>{
 const state=make();state.people=[person('Only',['junk'])];state.needs!['junk/job'].crew_size=3;assert.deepEqual(autoTeam(state,date,'junk/job').missing,['Driver missing.','Active Lead missing.']);assert.equal(autoTeam(state,date,'junk/job').warning,'2 more people recommended');
 assert(missingNeeds(state,'junk/job',state.people).includes('Driver missing.'));
});
test('crew shortage warns but does not prevent assignment; Driver still prevents it',()=>{
 const state=make();state.people=[person('Solo',['junk','driver'],'Lead')];const team={date,team_id:'team',name:'Solo',vehicle:'Sprinter',lead_id:'Solo'};state.members=[{date,team_id:'team',person_id:'Solo'}];
 assert.equal(crewWarning(state,'junk/job',state.people),'1 more person recommended');assert.deepEqual(missingNeeds(state,'junk/job',state.people),[]);assert(eligibleTeam(state,team,'Morning','junk/job',[]));
 state.people[0].skills=['junk'];assert(!eligibleTeam(state,team,'Morning','junk/job',[]));assert.deepEqual(missingNeeds(state,'junk/job',state.people),['Driver missing.']);
});
test('search finds a complete skill combination rather than using a greedy partial crew',()=>{
 const state=make();state.skills!.push({id:'extra',name:'Equipment',services:[]});state.needs!['junk/job'].required_skills.push('extra');state.people=[person('A',['junk'],'Lead'),person('B',['driver']),person('C',['driver','extra'])];const result=autoTeam(state,date,'junk/job');assert.deepEqual(result.people.map(p=>p.id),['A','C']);assert.deepEqual(result.missing,[]);
});
