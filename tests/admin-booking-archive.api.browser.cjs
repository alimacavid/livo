// Exercise the real REST deletion path with intercepted Auth/DB responses only.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE);
const base=process.env.ADMIN_BASE||'http://127.0.0.1:4342';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true}),context=await browser.newContext();
 const user={id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'fixture@example.com',app_metadata:{role:'admin'},user_metadata:{}};
 const token=Buffer.from('{"alg":"HS256"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated',app_metadata:user.app_metadata})).toString('base64url')+'.signature';
 await context.addInitScript(({user,token})=>localStorage.setItem('livo-admin-auth',JSON.stringify({access_token:token,refresh_token:'test',expires_at:Math.floor(Date.now()/1000)+3600,token_type:'bearer',user})),{user,token});
 const template=JSON.parse(fs.readFileSync('tests/fixtures/booking-live-row.json','utf8'));
 let rows=Array.from({length:102},(_,i)=>({...template,id:`00000000-0000-4000-8000-${String(i+1).padStart(12,'0')}`,customer_name:`Fixture ${i}`,visit_date:'2026-01-01',status:'pending'}));
 const deleted=[],unexpected=[];
 await context.route('**/*',async r=>{
 const u=new URL(r.request().url()),method=r.request().method();
 if(u.origin===new URL(base).origin)return r.continue();
 if(u.hostname!=='dlzmkkmnmrbvxoazzbpi.supabase.co'){unexpected.push(u.pathname);return r.abort()}
 let body=[];
 if(u.pathname==='/auth/v1/user')body=user;
 else if(u.pathname==='/rest/v1/bookings'){
 if(method==='GET')body=rows;
 else if(method==='PATCH'){
 const filter=u.searchParams.get('id');assert(filter?.startsWith('in.('));
 const ids=filter.slice(4,-1).split(',');assert(ids.length<=100);
 const patch=r.request().postDataJSON();assert.deepEqual(Object.keys(patch),['archived_at']);assert.equal(u.searchParams.get('archived_at'),patch.archived_at ? 'is.null' : 'not.is.null');if(patch.archived_at)assert(u.searchParams.get('or')?.startsWith('(status.eq.cancelled,visit_date.lt.'));
 body=rows.filter(b=>ids.includes(b.id)).map(b=>({id:b.id})); rows.forEach(b=>{if(ids.includes(b.id))b.archived_at=patch.archived_at});deleted.push(ids.length);
 }else unexpected.push(method+' '+u.pathname);
 }else if(!u.pathname.startsWith('/rest/v1/'))unexpected.push(method+' '+u.pathname);
 return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
 });
 const page=await context.newPage();await page.goto(base+'/admin/bookings/?tab=past');await page.waitForSelector('#select-all-past');
 await page.locator('#select-all-past').check();await page.locator('#archive-selected').click();
 await page.waitForFunction(()=>document.querySelector('#result-count')?.textContent.startsWith('0 results'));
 assert(rows.every(b=>b.archived_at));
 await page.getByRole('button',{name:'Archive',exact:true}).click();await page.locator('#select-all-past').check();await page.locator('#archive-selected').click();
 await page.waitForFunction(()=>document.querySelector('#result-count')?.textContent.startsWith('0 results'));
 assert(rows.every(b=>b.archived_at===null));
 assert.deepEqual(deleted,[100,2,100,2]);assert.deepEqual(unexpected,[]);
 console.log('PASS real REST path: 102 fixture rows archived and restored in ID-filtered 100+2 batches; only archived_at changed; zero customer-notification calls');
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
