import {validateBookingDate} from './new-booking.ts';
import type {Service} from './roster-model.ts';
export function bookingEditIdentity(date:string, serviceId:string, catalog:Service[], now=new Date()) {
  validateBookingDate(date,now);
  const service=catalog.find(s=>s.id===serviceId && s.id.trim());
  if(!service)throw new Error('Choose a service before saving this booking.');
  return {visit_date:date,admin_service_id:service.id};
}
