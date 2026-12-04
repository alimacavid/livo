import test from 'node:test';
import assert from 'node:assert/strict';
import {EMAIL_DOMAINS,completeEmail,suggestedEmail} from '../src/lib/admin/email-shortcuts.ts';
import {formatAddress} from '../src/lib/admin/model.ts';
import {addressParts} from '../src/lib/admin/address-autocomplete.ts';
import {crewMessage} from '../supabase/functions/_shared/crew-message.ts';
test('email shortcuts preserve the local part and typo suggestions never alter unrelated domains',()=>{
 assert.deepEqual(EMAIL_DOMAINS,['gmail.com','hotmail.com','outlook.com','yahoo.com','icloud.com','shaw.ca','telus.net']);
 assert.equal(completeEmail('alex+jobs@','gmail.com'),'alex+jobs@gmail.com');
 assert.equal(completeEmail('alex@gmial.com','outlook.com'),'alex@outlook.com');
 for(const domain of ['gmial','gmal','gamil','gnail'])assert.equal(suggestedEmail('alex@'+domain+'.com'),'alex@gmail.com');
 for(const [typed,fixed] of [['hotmial','hotmail'],['yahooo','yahoo'],['outlok','outlook'],['icould','icloud']])assert.equal(suggestedEmail('alex@'+typed+'.com'),'alex@'+fixed+'.com');
 assert.equal(suggestedEmail('alex@gmail.con'),'alex@gmail.com');
 for(const value of ['alex@gmail.com','alex@business.ca','alex@shaw.ca','alex@telus.net','alex@@gmial.com','@gmial.com'])assert.equal(suggestedEmail(value),'');
});
test('unit is separate from the Google street address and formatted once with city',()=>{
 const result=addressParts({formattedAddress:'1205-2789 Shaughnessy St, Port Coquitlam, BC, Canada',addressComponents:[{longText:'1205',types:['subpremise']},{longText:'2789',types:['street_number']},{longText:'Shaughnessy Street',shortText:'Shaughnessy St',types:['route']},{longText:'Port Coquitlam',types:['locality']},{longText:'V3C 3A7',types:['postal_code']},{longText:'Canada',shortText:'CA',types:['country']}]});
 assert.equal(result.address,'2789 Shaughnessy St');assert.equal(result.unit,'1205');assert.equal(result.city,'Port Coquitlam');
 assert.equal(formatAddress(result),'#1205 – 2789 Shaughnessy St, Port Coquitlam');
 assert.equal(formatAddress({unit:'#1205',address:'2789 Shaughnessy St',city:'Port Coquitlam'}),'#1205 – 2789 Shaughnessy St, Port Coquitlam');
 assert.equal(formatAddress({unit:'Suite 1205',address:'2789 Shaughnessy St, Port Coquitlam',city:'Port Coquitlam'}),'#1205 – 2789 Shaughnessy St, Port Coquitlam');
 assert.equal(formatAddress({address:'Old address, Vancouver, BC',city:'Vancouver'}),'Old address, Vancouver, BC');
 const message=crewMessage({id:'fixture',kind:'booking',status:'confirmed',crew_lead_id:null,customer_name:'Alex Example',visit_date:'2026-12-03',visit_time:'Morning',address:result.address,unit:result.unit,city:result.city,access_notes:null,items:[]});
 assert(message.includes('#1205 – 2789 Shaughnessy St, Port Coquitlam'));
});
