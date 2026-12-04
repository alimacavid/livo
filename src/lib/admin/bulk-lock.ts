import {localParts,type Booking} from './model.ts';
import {datePlus,monday,SESSIONS,type Session,type Service} from './roster-model.ts';
export function lockDatePast(date:string,now=new Date()){return date<localParts(now).date;}
export function validateLockDates(dates:string[],now=new Date()){
 if(!dates.length)throw new Error('Choose at least one future or current date.');
 for(const date of dates){const parsed=new Date(date+'T12:00:00Z');if(!/^\d{4}-\d{2}-\d{2}$/.test(date)||!Number.isFinite(+parsed)||parsed.toISOString().slice(0,10)!==date)throw new Error('Choose complete, valid dates.');if(lockDatePast(date,now))throw new Error('Past dates cannot be locked or unlocked (Vancouver time).');}
}
export function addLockMonths(date:string,months:number){
 const y=Number(date.slice(0,4)),m=Number(date.slice(5,7))-1,d=Number(date.slice(8));
 const value=new Date(Date.UTC(y,m+months,1,12)),last=new Date(Date.UTC(value.getUTCFullYear(),value.getUTCMonth()+1,0,12)).getUTCDate();
 value.setUTCDate(Math.min(d,last));return value.toISOString().slice(0,10);
}
export function lockPreset(preset:string,now=new Date()){
 const today=localParts(now).date,first=today.slice(0,7)+'-01';
 let from=first,to=datePlus(addLockMonths(first,1),-1);
 if(preset==='this-week'){from=monday(today);to=datePlus(from,6);}
 if(preset==='next-week'){from=datePlus(monday(today),7);to=datePlus(from,6);}
 if(preset==='next-month'){from=addLockMonths(first,1);to=datePlus(addLockMonths(from,1),-1);}
 return {from:from<today?today:from,to};
}
export type BulkLockSelection={from:string;to:string;weekdays:number[];sessions:Session[];services:string[];allServices:boolean;note:string};
export function bulkLockPlan(selection:BulkLockSelection,jobs:Booking[],catalog:Service[],now=new Date()){
 validateLockDates([selection.from,selection.to],now);
 if(selection.to<selection.from)throw new Error('To must be on or after From.');
 if(selection.to>addLockMonths(selection.from,6))throw new Error('Choose a range of at most six calendar months.');
 if(!selection.weekdays.length||selection.weekdays.some(d=>!Number.isInteger(d)||d<0||d>6))throw new Error('Choose at least one day of the week.');
 const sessions=[...new Set(selection.sessions)];
 if(!sessions.length||sessions.some(s=>!SESSIONS.includes(s)))throw new Error('Choose at least one session.');
 const services=[...new Set(selection.allServices?catalog.map(s=>s.id):selection.services)];
 if(!services.length||services.some(id=>!catalog.some(s=>s.id===id)))throw new Error('Choose at least one valid service.');
 if(selection.note.length>50000)throw new Error('Keep the private note under 50,000 characters.');
 const dates:string[]=[];
 for(let date=selection.from;date<=selection.to;date=datePlus(date,1))if(selection.weekdays.includes(new Date(date+'T12:00:00Z').getUTCDay()))dates.push(date);
 if(!dates.length)throw new Error('No dates match those weekdays in this range.');
 const bookedDays=new Set(jobs.filter(b=>b.kind==='booking'&&b.status!=='cancelled'&&dates.includes(b.visit_date)).map(b=>b.visit_date)).size;
 return {...selection,dates,sessions,services,sessionCount:dates.length*sessions.length,serviceCount:services.length,bookedDays};
}
export type BulkLockPlan=ReturnType<typeof bulkLockPlan>;
export function lockBatches(dates:string[],services:(string|null)[]){
 const batches:{dates:string[];service:string|null}[]=[];
 for(const service of services)for(let i=0;i<dates.length;i+=7)batches.push({dates:dates.slice(i,i+7),service});
 return batches;
}
