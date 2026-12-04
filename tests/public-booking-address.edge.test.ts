import { setClient } from './support/crew-db.ts';
const assert = (value: unknown, message='Assertion failed') => { if(!value) throw new Error(message); };
let handler: (req:Request)=>Promise<Response>;
Deno.serve = ((fn:typeof handler)=>{handler=fn;return {} as any;}) as typeof Deno.serve;
await import('../supabase/functions/send-booking-confirmation/index.ts');
Deno.test('v13 unit/city/postal persist, both emails show unit once, SMS stays <=160',async()=>{
 const inserts:any[]=[],sms:string[]=[],emails:any[]=[];
 setClient({rpc:async()=>({data:[{session:'Morning',available:true}]}),from:(table:string)=>{assert(table==='bookings','Unexpected table write');const q:any={insert:(row:any)=>{inserts.push(row);return q;},select:()=>q,single:async()=>({data:{id:'00000000-0000-4000-8000-000000000001'},error:null})};return q;}});
 const originalFetch=globalThis.fetch;
 globalThis.fetch=(async(url:any,options:any)=>{
  if(String(url).startsWith('https://api.twilio.com/'))sms.push(new URLSearchParams(options.body).get('Body')!);
  else if(String(url)==='https://api.resend.com/emails')emails.push(JSON.parse(options.body));
  else throw new Error('Unexpected network request');
  return new Response(JSON.stringify({sid:'MOCK',id:'MOCK'}));
 }) as typeof fetch;
 const env=['TWILIO_ACCOUNT_SID','TWILIO_AUTH_TOKEN','TWILIO_FROM','RESEND_API_KEY','RESEND_FROM','LIVO_ALERT_PHONE','LIVO_ALERT_EMAIL'];const old=env.map(k=>Deno.env.get(k));for(const k of env)Deno.env.set(k,k.includes('EMAIL')?'alert@example.com':'mock-only');
 const body={kind:'booking',name:'Example Customer',email:'customer@example.com',phone:'+16045550199',address:'2789 Shaughnessy St',unit:'1205',city:'Port Coquitlam',postal_code:'v3c 3a7',date:'2026-12-17',time:'Morning',div:'house-cleaning',sub:'regular-cleaning',service:'A very long service '.repeat(20),items:[{svcName:'House cleaning',group:'Regular',size:'1 bedroom',freq:'One-Time',price:195}],total:195,save:false};
 const request=(payload:any)=>new Request('https://example.invalid',{method:'POST',body:JSON.stringify(payload),headers:{'Content-Type':'application/json'}});
 try {
  assert((await handler(request(body))).status===200);
  assert(inserts[0].address===body.address);assert(inserts[0].unit==='1205');assert(inserts[0].city==='Port Coquitlam');assert(inserts[0].postal_code==='V3C 3A7');
  assert(emails.length===2);for(const e of emails){assert(e.html.includes('#1205 – 2789 Shaughnessy St, Port Coquitlam'));assert(!e.html.includes('##1205'));}
  assert(sms.length===2);for(const text of sms)assert(text.length<=160,'SMS exceeded 160 chars');assert(sms[0].endsWith('Questions? Call 888-802-LIVO.'));
  assert((await handler(request({...body,unit:'1'.repeat(21)}))).status===400);assert(inserts.length===1);
  // Older clients keep working when their address already includes the city.
  assert((await handler(request({...body,unit:undefined,city:undefined,postal_code:undefined,address:'100 Old St, Vancouver'}))).status===200);
  assert(inserts[1].unit===null);assert(emails[2].html.includes('100 Old St, Vancouver'));assert(!emails[2].html.includes('Vancouver, Vancouver'));
 } finally {globalThis.fetch=originalFetch;env.forEach((k,i)=>old[i]===undefined?Deno.env.delete(k):Deno.env.set(k,old[i]!));}
});
