// No live Auth requests: recovery emails, passwords and sessions are all mocked.
const assert = require('node:assert/strict');
const fs = require('node:fs');
const {chromium} = require(process.env.LIVO_PLAYWRIGHT_MODULE || 'playwright');
const base = process.env.ADMIN_BASE || 'http://127.0.0.1:4342';
const artifact = process.env.LIVO_ARTIFACT_DIR || '..';
const user = {id:'00000000-0000-4000-8000-000000000001',aud:'authenticated',role:'authenticated',email:'admin@example.com',app_metadata:{role:'admin'},user_metadata:{},created_at:new Date().toISOString()};
const token = Buffer.from('{"alg":"HS256","typ":"JWT"}').toString('base64url')+'.'+Buffer.from(JSON.stringify({sub:user.id,exp:Math.floor(Date.now()/1000)+3600,role:'authenticated'})).toString('base64url')+'.c2lnbmF0dXJl';
const session = {access_token:token,refresh_token:'mock-recovery',expires_in:3600,token_type:'bearer',user};
const hash = '#type=recovery&access_token='+token+'&refresh_token=mock-recovery';
const neutral = "If this email belongs to a LIVO admin, we've sent a reset link.";
(async()=>{
 const browser = await chromium.launch({channel:'chrome',headless:true});
 try {
 for(const width of [1440,390]) {
  const context = await browser.newContext({viewport:{width,height:900}});
  let mode='normal',updates=0,requests=0;
  const errors=[],blocked=[];
  await context.route('**/*', async route=>{
   const req=route.request(),url=new URL(req.url());
   if(url.origin===new URL(base).origin) return route.continue();
   if(url.hostname==='dlzmkkmnmrbvxoazzbpi.supabase.co') {
    if(url.pathname==='/auth/v1/recover') {
     requests++;assert.equal(url.searchParams.get('redirect_to'),'https://livoland.com/admin/reset');
     return route.fulfill({status:mode==='limited'?429:200,json:mode==='limited'?{code:'over_email_send_rate_limit',msg:'mock rate limit'}:{}});
    }
    if(url.pathname==='/auth/v1/user') {
     if(req.method()==='PUT'){updates++;assert.equal(req.postDataJSON().password,'a unique new passphrase');}
     if(mode==='expired') return route.fulfill({status:401,json:{code:'bad_jwt',msg:'expired'}});
     return route.fulfill({json:{...user,app_metadata:{role:mode==='nonadmin'?'customer':'admin'}}});
    }
    if(url.pathname==='/auth/v1/logout')return route.fulfill({status:204,body:''});
    blocked.push(req.method()+' '+url.pathname);return route.abort();
   }
   return route.abort();
  });
  const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
  const check=async name=>{
   await page.addScriptTag({path:process.env.LIVO_AXE_PATH||'../audit-axe.min.js'});
   const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)})));
   assert.deepEqual(violations,[],name+' axe');
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth),name+' overflow');
  };
  await page.goto(base+'/admin/login');await page.getByRole('link',{name:'Forgot password?'}).click();
  await page.getByLabel('Email',{exact:true}).fill('unknown@example.com');
  await page.getByRole('button',{name:'Send reset link'}).click();
  await page.getByText(neutral,{exact:true}).waitFor();assert.equal(requests,1);await check('neutral recovery');
  await page.screenshot({path:`${artifact}/live-fixes-recovery-sent-${width}.png`,fullPage:true});
  mode='limited';await page.goto(base+'/admin/login?recovery=1');await page.getByLabel('Email',{exact:true}).fill('admin@example.com');await page.getByRole('button',{name:'Send reset link'}).click();await page.getByText('Too many requests. Please wait a few minutes before trying again.',{exact:true}).waitFor();assert(await page.getByRole('button',{name:'Send reset link'}).isEnabled());
  mode='normal';await page.goto(base+'/admin/reset#error=access_denied&error_code=otp_expired');await page.getByRole('heading',{name:'Reset link unavailable'}).waitFor();assert.equal(new URL(page.url()).hash,'');await check('expired reset');assert.equal(updates,0);
  for(const testMode of ['expired','nonadmin']) {mode=testMode;await page.goto(base+'/admin/reset'+hash);await page.getByRole('heading',{name:'Reset link unavailable'}).waitFor();assert.equal(updates,0);}
  mode='normal';await page.goto(base+'/admin/reset'+hash);await page.getByLabel('New password',{exact:true}).waitFor();assert.equal(new URL(page.url()).hash,'');
  assert.equal(await page.getByLabel('New password',{exact:true}).getAttribute('minlength'),'12');
  await page.getByLabel('New password',{exact:true}).fill('a unique new passphrase');await page.getByLabel('Confirm password',{exact:true}).fill('a different long passphrase');await page.getByRole('button',{name:'Save password'}).click();await page.getByText('The passwords do not match.',{exact:true}).waitFor();assert.equal(updates,0);
  await page.getByLabel('Confirm password',{exact:true}).fill('a unique new passphrase');await check('new password');
  await page.screenshot({path:`${artifact}/live-fixes-reset-${width}.png`,fullPage:true});
  assert.equal(await page.evaluate(()=>Object.keys(localStorage).some(k=>k.includes('recovery'))),false);
  await page.getByRole('button',{name:'Save password'}).click();await page.getByRole('heading',{name:'Password updated'}).waitFor();assert.equal(updates,1);
  await page.goto(base+'/admin/reset');await page.getByRole('heading',{name:'Reset link unavailable'}).waitFor();assert.equal(updates,1);
  assert.deepEqual(errors,[]);assert.deepEqual(blocked,[]);await context.close();
  console.log('PASS',width,'neutral reset request, rate limit, expired/used/non-admin recovery, token removal, confirmation, mocked update, axe, no overflow; no live writes');
 }
 } finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
