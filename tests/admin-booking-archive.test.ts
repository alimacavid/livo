import test from 'node:test';
import assert from 'node:assert/strict';
import { bookingMatchesTab, dashboard, customerRows, history, type Booking, type Data } from '../src/lib/admin/model.ts';
import { archiveCsv } from '../src/lib/admin/booking-cleanup.ts';
const b={id:'archived',archived_at:'2026-12-04T12:00:00Z',customer_name:'=HYPERLINK("bad")',customer_phone:'+16045550101',customer_email:'a@example.com',visit_date:'2026-12-04',visit_time:'Morning',created_at:'2026-12-01',status:'pending',kind:'booking',total:205,is_paid:false,items:[{svcName:'House, cleaning',price:205}]} as Booking;
test('archived records excluded from normal tabs, attention/revenue and CRM; restore reappears',()=>{
 for(const tab of ['all','upcoming','past','cancelled','quotes']) assert(!bookingMatchesTab(b,tab,'2026-12-05'));
 assert(bookingMatchesTab(b,'archive','2026-12-05'));
 assert(!bookingMatchesTab({...b,status:'cancelled'},'cancelled','2026-12-05'));
 assert(!bookingMatchesTab({...b,kind:'quote'},'quotes','2026-12-05'));
 const summary=dashboard([b],new Date('2026-12-04T20:00Z'));
 assert.equal(summary.jobs.length,0);assert.equal(summary.unpaid.length,0);assert.equal(summary.value,0);
 const data={bookings:[b],customers:[],staff:[],places:[],details:[]} as Data;
 assert.equal(customerRows(data).length,0);assert.equal(history(data,b.customer_phone).length,0);
 assert(bookingMatchesTab({...b,archived_at:null},'past','2026-12-05'));
 const restored={...data,bookings:[{...b,archived_at:null}]};
 assert.equal(customerRows(restored).length,1);assert.equal(history(restored,b.customer_phone).length,1);
});
test('CSV has accountant columns, stable numbers, quoting and spreadsheet formula protection',()=>{
 const csv=archiveCsv([b]);
 assert(csv.startsWith('\uFEFF"date","customer","service","total","status","paid"\r\n'));
 assert(csv.includes('"\'=HYPERLINK(""bad"")"'));assert(csv.includes('"House, cleaning","205","pending","Unpaid"'));
});

