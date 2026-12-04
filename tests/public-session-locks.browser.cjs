// Fixture-only integration: admin lock UI -> public picker -> admin unlock.
// No live data writes. Set ADMIN_BASE to the preview to exercise its exact bundle.
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.ADMIN_BASE||'http://127.0.0.1:4342';
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});
for(const width of [1280,390]) {
 const c=await browser.newContext({viewport:{width,height:900}});
 await c.route('https://**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
 await c.addInitScript(()=>{if(window!==window.top||!/^https?:$/.test(location.protocol))return;if(sessionStorage.getItem('b1-fixture'))return;
 sessionStorage.setItem('livo-admin-demo',JSON.stringify({bookings:[],staff:[],customers:[],places:[],details:[]}));
 sessionStorage.setItem('livo-admin-roster-v2',JSON.stringify({people:[],teams:[],daily:[],members:[],blocks:[],service_lengths:{}}));
 sessionStorage.setItem('b1-fixture','1');});
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));await p.clock.setFixedTime(new Date('2026-12-04T20:00:00Z'));
 const check=async()=>{await p.waitForTimeout(700);await p.addScriptTag({content:fs.readFileSync('../audit-axe.min.js','utf8')});const result=await p.evaluate(async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}));assert(!result.overflow);assert.deepEqual(result.violations,[]);};
 const schedule=async()=>{await p.goto(base+'/admin/schedule/?date=2026-12-17&view=week&demo=1');await p.addStyleTag({content:'[data-netlify-deploy-id]{display:none!important}'});await p.waitForSelector('[data-lock-cell="2026-12-17"]');};
 await schedule();await p.locator('[data-lock-cell="2026-12-17"][data-lock-session=Morning]').click();
 await p.locator('[name=lock_service]').selectOption('house-cleaning/regular-cleaning');await p.locator('[name=private_note]').fill('PRIVATE: staff meeting');await p.getByRole('button',{name:'Lock session',exact:true}).click();await p.waitForSelector('dialog',{state:'detached'});
 await p.locator('[data-lock-day="2026-12-18"]').click();await p.getByRole('button',{name:'Lock',exact:true}).click();await p.locator('[data-confirm-bulk]').click();await p.waitForSelector('dialog',{state:'detached'});
 const resume=async(div='house-cleaning',sub='regular-cleaning',date='2026-12-17',time='Midday')=>{await p.evaluate(({div,sub,date,time})=>sessionStorage.setItem('livo-book-resume',JSON.stringify({seg:'residential',div,sub,tier:'1bed',fullBathrooms:1,halfBathrooms:0,date,time,save:false,c:{name:'Example Customer',phone:'6045550199',email:'example@example.com',city:'Coquitlam',address:'100 Example St'}})),{div,sub,date,time});await p.goto(base+'/book?resume=1');await p.addStyleTag({content:'[data-netlify-deploy-id]{display:none!important}'});await p.waitForSelector('#c-name');await p.locator('#bk-back').click();await p.waitForSelector('[data-time]');};
 await resume();await p.waitForFunction(()=>!document.querySelector('[data-time=Midday]').disabled);
 assert(await p.locator('[data-time=Morning]').isDisabled());assert((await p.locator('[data-time=Morning]').innerText()).includes('Unavailable'));
 assert.equal(await p.locator('[data-time=Evening]').count(),0);assert(!(await p.locator('#bk-view').innerText()).includes('PRIVATE'));
 await check();await p.screenshot({path:`../public-locks-time-${width}.png`,fullPage:true});
 await p.locator('[data-back-date]').click();await p.waitForFunction(()=>document.querySelector('[data-date="2026-12-17"]')&&!document.querySelector('[data-date="2026-12-17"]').disabled);
 assert(await p.locator('[data-date="2026-12-18"]').isDisabled());await check();await p.screenshot({path:`../public-locks-date-${width}.png`,fullPage:true});
 await resume('airbnb-cleaning','turnover-cleaning','2026-12-17','Standard Turnover');await p.waitForFunction(()=>!document.querySelector('[data-time="Standard Turnover"]').disabled);
 assert.deepEqual(await p.locator('[data-time]').evaluateAll(xs=>xs.map(x=>x.dataset.time)),['Standard Turnover','Late Turnover']);
 assert((await p.locator('[data-time="Standard Turnover"]').innerText()).includes('Midday'));await check();
 await schedule();await p.locator('[data-unlock-date="2026-12-17"][data-unlock-session=Morning][data-unlock-service="house-cleaning/regular-cleaning"]').click();
 await p.waitForFunction(()=>!JSON.parse(sessionStorage.getItem('livo-admin-roster-v2')).blocks.some(b=>b.date==='2026-12-17'&&b.blocked));
 await p.locator('[data-lock-day="2026-12-18"]').click();await p.locator('#bulk-lock-form').getByRole('button',{name:'Unlock',exact:true}).click();await p.locator('[data-confirm-bulk]').click();await p.waitForSelector('dialog',{state:'detached'});
 await resume();await p.waitForFunction(()=>!document.querySelector('[data-time=Morning]').disabled);
 assert.deepEqual(errors,[]);console.log('PASS',width,'admin service/day locks, public unavailable/day disabled, privacy, Airbnb mapping, unlock, axe and overflow');await c.close();
}await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
