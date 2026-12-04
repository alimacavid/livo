import type {Booking} from './model.ts';
import {autoTeam,eligibleTeam,membersOf,needsOf,crewWarning,serviceOf,sessionOf,serviceLength,SESSIONS,type Roster,type Service,type Session} from './roster-model.ts';
export type DaySuggestion={jobId:string;service:string;session:Session;teamId:string;name:string;vehicle:string;members:string[];lead:string;isNew:boolean;warning:string};
export function autoDayPlan(state:Roster,jobs:Booking[],date:string,catalog:Service[]) {
 const work: Roster=structuredClone(state), booked=structuredClone(jobs);
 const suggestions:DaySuggestion[]=[],unresolved:{jobId:string;reason:string}[]=[];
 const pending=booked.filter(b=>b.visit_date===date && b.kind==='booking' && !['cancelled','completed'].includes(b.status) && !b.team_id)
   .sort((a,b)=>needsOf(work,serviceOf(b,catalog)).required_skills.length-needsOf(work,serviceOf(a,catalog)).required_skills.length || a.id.localeCompare(b.id));
 for(const job of pending) {
  const service=serviceOf(job,catalog);
  if(!service){unresolved.push({jobId:job.id,reason:'Review the booking service first.'});continue;}
  const sessions=sessionOf(job)?[sessionOf(job)!]:[...SESSIONS];
  let team=work.daily.filter(t=>t.date===date).find(t=>sessions.some(s=>eligibleTeam(work,t,s,service,booked,job.id)));
  let session=team?sessions.find(s=>eligibleTeam(work,team!,s,service,booked,job.id)):undefined;
  let isNew=false;
  if(!team){
   const picked=autoTeam(work,date,service);
   if(picked.missing.length){unresolved.push({jobId:job.id,reason:picked.missing.join(' ')});continue;}
   const teamId='suggested-'+suggestions.filter(s=>s.isNew).length;
   const lead=picked.people.find(p=>p.role==='Lead')!;
   const candidate={date,team_id:teamId,name:'Suggested team '+(suggestions.filter(s=>s.isNew).length+1),vehicle:needsOf(work,service).equipment_notes,lead_id:lead.id};
   const next={...work,daily:[...work.daily,candidate],members:[...work.members,...picked.people.map(p=>({date,team_id:teamId,person_id:p.id}))]};
   session=sessions.find(s=>eligibleTeam(next,candidate,s,service,booked,job.id));
   if(!session){unresolved.push({jobId:job.id,reason:'Required consecutive sessions are locked or unavailable.'});continue;}
   work.daily=next.daily;work.members=next.members;team=candidate;isNew=true;
  }
  const people=membersOf(work,team!);
  suggestions.push({jobId:job.id,service,session:session!,teamId:team!.team_id,name:team!.name,vehicle:team!.vehicle,members:people.map(p=>p.id),lead:team!.lead_id!,isNew,warning:crewWarning(work,service,people)});
  Object.assign(job,{team_id:team!.team_id,session,admin_service_id:service,session_length:serviceLength(work,service)});
 }
 return {date,suggestions,unresolved};
}
