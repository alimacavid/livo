import type {Booking} from './model.ts';
import {SESSIONS,occupiedSessions,serviceLength,teamBlocked,teamJobs,type Roster,type Session} from './roster-model.ts';
export function bookingSessionState(state:Roster,jobs:Booking[],date:string,service:string,start:Session):{available:boolean;label:string;note?:string} {
  const index=SESSIONS.indexOf(start),length=serviceLength(state,service),span=SESSIONS.slice(index,index+length);
  if(index<0 || span.length!==length)return {available:false,label:"Doesn't fit"};
  const global=state.blocks.filter(b=>b.date===date && b.team_id===null && span.includes(b.session) && b.blocked && (!b.service_id || b.service_id===service));
  if(global.length)return {available:false,label:'Locked',note:[...new Set(global.map(b=>b.internal_note).filter(Boolean))].join(' · ')};
  const teams=state.daily.filter(t=>t.date===date);
  // A day with no roster yet can still receive jobs for job-first team planning.
  if(!teams.length)return {available:true,label:''};
  const unassigned=jobs.filter(b=>b.visit_date===date && b.kind==='booking' && b.status!=='cancelled' && !b.team_id);
  const free=(session:Session)=>teams.filter(t=>!teamBlocked(state,date,t.team_id,session,service) && !teamJobs(jobs,date,t.team_id,session).length);
  if(span.some(session=>teams.every(t=>teamBlocked(state,date,t.team_id,session,service))))return {available:false,label:'Locked',note:[...new Set(state.blocks.filter(b=>b.date===date && span.includes(b.session) && b.blocked && (!b.service_id || b.service_id===service)).map(b=>b.internal_note).filter(Boolean))].join(' · ')};
  const fits=teams.some(t=>span.every(session=>free(session).some(other=>other.team_id===t.team_id)));
  const capacity=span.every(session=>free(session).length>unassigned.filter(b=>occupiedSessions(b).includes(session)).length);
  return fits && capacity ? {available:true,label:''} : {available:false,label:'Full'};
}
