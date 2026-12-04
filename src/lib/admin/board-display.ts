import {datePlus,monday,mappedSession,occupiedSessions,serviceOf,type Service,type Session} from './roster-model.ts';
import type {Booking} from './model.ts';
export function serviceMissing(job:Booking,catalog:Service[]) {
 return !job.admin_service_id || !catalog.some(s=>s.id===job.admin_service_id);
}
// Display legacy/unresolved records without changing capacity or saved assignment rules.
export function displaySessions(job:Booking):Session[] {
 const occupied=occupiedSessions(job);
 if(occupied.length)return occupied;
 const start=mappedSession(job.session || job.visit_time);
 return start?[start]:[];
}
export function matchesServiceFilter(job:Booking,filter:string,catalog:Service[]) {
 return serviceMissing(job,catalog) || !filter || serviceOf(job,catalog)===filter;
}
export function monthDates(date:string) {
 const start=monday(date.slice(0,7)+'-01');
 return Array.from({length:42},(_,i)=>datePlus(start,i));
}
export function shiftMonth(date:string,delta:number) {
 const value=new Date(date.slice(0,7)+'-01T12:00:00Z');
 value.setUTCMonth(value.getUTCMonth()+delta);
 return value.toISOString().slice(0,10);
}
