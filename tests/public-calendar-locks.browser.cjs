// Public lock-only calendar regression. All backend calls are mocked; no live writes.
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PUBLIC_BASE||'http://127.0.0.1:4342';
(async()=>{const b=await chromium.launch({channel:'chrome',headless:true});for(const width of [1280,390]){
 const c=await b.newContext({viewport:{width,height:844}});let full=false,unlocked=false,hold=false,release,reads=0,writes=0;
 await c.route('**/*',async r=>{const u=new URL(r.request().url());
  if(u.hostname==='livoland.com')return r.fulfill({response:await c.request.get(base+u.pathname+u.search)});
  if(u.pathname.endsWith('/rpc/public_session_availability')){reads++;if(hold)await new Promise(resolve=>{release=resolve;});const q=r.request().postDataJSON(),rows=[];
   for(let d=new Date(q.p_from+'T12:00Z');d.toISOString().slice(0,10)<=q.p_to;d.setUTCDate(d.getUTCDate()+1))for(const session of ['Morning','Midday','Afternoon']){
    const date=d.toISOString().slice(0,10),locked=date==='2026-12-18'||date==='2026-12-17'&&!unlocked&&(full||session==='Morning');
    rows.push({date,session,available:!locked,internal_note:'PRIVATE REASON',count:8});
   }return r.fulfill({json:rows});
  }
  if(r.request().method()!=='GET')writes++;return r.abort();
 });
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-04T20:00Z'));
 await p.goto('https://livoland.com/book');await p.evaluate(()=>sessionStorage.setItem('livo-book-resume',JSON.stringify({seg:'residential',div:'house-cleaning',sub:'regular-cleaning',tier:'1bed',fullBathrooms:1,halfBathrooms:0,date:'2026-12-17',time:'Midday',save:false,c:{name:'Fixture Customer',phone:'6045550199',email:'fixture@example.com',city:'Coquitlam',address:'100 Example St'}})));
 await p.goto('https://livoland.com/book?resume=1');await p.addStyleTag({content:'[data-netlify-deploy-id]{display:none!important}'});await p.waitForSelector('#c-name');await p.locator('#bk-back').click();await p.waitForFunction(()=>document.querySelector('[data-time=Midday]')&&!document.querySelector('[data-time=Midday]').disabled);
 assert(await p.locator('[data-time=Morning]').isDisabled());assert((await p.locator('[data-time=Morning]').innerText()).includes('Unavailable'));assert(!(await p.locator('#bk-view').innerText()).includes('PRIVATE'));
 const check=async()=>{await p.waitForTimeout(450);await p.addScriptTag({content:fs.readFileSync('../audit-axe.min.js','utf8')});const result=await p.evaluate(async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>v.id)}));assert(!result.overflow);assert.deepEqual(result.violations,[]);};
 await check();await p.screenshot({path:`../public-calendar-sessions-${width}.png`,fullPage:true});
 // An admin locks the selected day after the customer has already loaded it.
 full=true;hold=true;const before=reads;await p.locator('[data-back-date]').click();await p.waitForFunction(()=>document.body.textContent.includes('Checking availability'));
 const selected=p.locator('[data-date="2026-12-17"]');assert(await selected.isDisabled());assert.equal(await selected.getAttribute('aria-pressed'),'false');assert(!(await selected.getAttribute('class')).includes('bg-purple'));assert(await p.locator('#bk-next').isDisabled());
 while(!release)await p.waitForTimeout(10);hold=false;release();await p.waitForFunction(()=>!document.body.textContent.includes('Checking availability'));
 assert(reads>before);assert(await selected.isDisabled());assert((await selected.getAttribute('class')).includes('bg-cloud'));assert(await p.locator('[data-date="2026-12-18"]').isDisabled());assert(await p.locator('[data-date="2026-12-19"]').isEnabled());assert(!(await p.locator('#bk-view').innerText()).includes('PRIVATE'));
 await check();await p.screenshot({path:`../public-calendar-locked-day-${width}.png`,fullPage:true});
 // Returning to the browser rechecks a subsequent unlock without dropping customer answers.
 unlocked=true;const oldReads=reads;await p.evaluate(()=>window.dispatchEvent(new Event('focus')));await p.waitForFunction(()=>!document.querySelector('[data-date="2026-12-17"]').disabled);assert(reads>oldReads);
 await selected.click();await p.locator('#bk-next').click();await p.waitForFunction(()=>document.querySelector('[data-time=Morning]')&&!document.querySelector('[data-time=Morning]').disabled);await p.locator('[data-time=Midday]').click();await p.locator('#bk-next').click();assert.equal(await p.locator('#c-name').inputValue(),'Fixture Customer');assert.equal(await p.locator('#c-email').inputValue(),'fixture@example.com');
 assert.equal(writes,0);assert.deepEqual(errors,[]);await c.close();console.log('PASS',width,'grey selected/full days, partial locks, stale cache disabled, picker/tab refresh, unlock, retained answers, privacy, axe/no overflow; zero writes');
}await b.close();})().catch(e=>{console.error(e);process.exit(1)});
