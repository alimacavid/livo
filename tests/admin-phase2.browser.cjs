// Admin-only fixture tests. Every external request is blocked. No live writes.
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const fs=require('node:fs'), assert=require('node:assert/strict');
const base=process.env.ADMIN_BASE||'http://127.0.0.1:4330';
const axe=fs.readFileSync(process.env.LIVO_AXE_PATH||'../audit-axe.min.js','utf8');
const HOUSE='house-cleaning/regular-cleaning',AIRBNB='airbnb-cleaning/turnover-cleaning',JUNK='junk-removal/single-item-pickup';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true}),results=[];
 for(const width of [1280,390]){
  const context=await browser.newContext({viewport:{width,height:900}});await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  const check=async label=>{await page.addScriptTag({content:axe});const r=await page.evaluate(async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}));assert(!r.overflow,label+' overflow');assert.deepEqual(r.violations,[],label);results.push({label,width,...r});};
  await page.goto(base+'/admin/people?demo=1');await page.waitForSelector('[data-person-card]');await check('People');
  assert.equal(await page.locator('.sidebar .brand img').getAttribute('width'),'120');
  assert.equal(await page.locator('.sidebar .nav-soon').count(),4);
  assert.equal(await page.locator('.sidebar-account strong').innerText(),'Ali Javid');
  assert.equal(await page.locator('.sidebar a[aria-current=page]').getAttribute('href'),'/admin/people?demo=1');
  if(width===390){await page.locator('.mobile-more summary').click();assert(await page.locator('.more-panel a[href*="/admin/people"]').isVisible());assert(await page.locator('.more-panel a[href*="/admin/team-up"]').isVisible());await check('Phone More menu');await page.locator('.mobile-more summary').click();}
  const today=await page.evaluate(()=>{const parts=new Intl.DateTimeFormat('en-CA',{timeZone:'America/Vancouver',year:'numeric',month:'2-digit',day:'2-digit'}).formatToParts(new Date());return ['year','month','day'].map(k=>parts.find(p=>p.type===k).value).join('-');});
  await page.locator('#add-person').click();await page.waitForSelector('dialog[open]');
  await page.locator('dialog [name=name]').fill('Riley Example');await page.locator('dialog [name=phone]').fill('6045550198');await page.locator('dialog [name=role]').selectOption('Lead');
  for(const id of [HOUSE,AIRBNB])await page.locator(`dialog [name=skills][value="${id}"]`).check();
  await page.locator('dialog [name=photo]').setInputFiles({name:'profile.png',mimeType:'image/png',buffer:Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mP8/x8AAwMCAO+jRZkAAAAASUVORK5CYII=','base64')});
  await check('Person editor');await page.getByRole('button',{name:'Save person',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  const riley=await page.locator('[data-person-card]').filter({hasText:'Riley Example'}).getAttribute('data-person-card');
  assert.equal(await page.locator(`[data-person-card="${riley}"] img`).count(),1);
  await page.locator(`[data-toggle-person="${riley}"]`).click();await page.waitForFunction(id=>document.querySelector(`[data-toggle-person="${id}"]`).getAttribute('aria-checked')==='false',riley);
  await page.locator('[data-people-filter=off]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-person-card]').length===1);
  await page.locator(`[data-toggle-person="${riley}"]`).click();await page.waitForFunction(()=>document.querySelectorAll('[data-person-card]').length===0);
  await page.locator('[data-people-filter=all]').click();await page.waitForSelector('[data-person-card]');
  await page.locator('[data-edit-person="demo-staff-1"]').click();await page.locator(`dialog [name=skills][value="${JUNK}"]`).check();await page.getByRole('button',{name:'Save person',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  await page.goto(base+'/admin/team-up?demo=1');await page.waitForSelector('#add-team');
  for(const [name,vehicle] of [['Team One','Minivan'],['Team Two','Sprinter']]){await page.locator('#add-team').click();assert.equal(await page.locator('dialog [name=capacity]').inputValue(),'1');await page.locator('dialog [name=name]').fill(name);await page.locator('dialog [name=vehicle]').fill(vehicle);await page.getByRole('button',{name:'Save team',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});}
  const teams=await page.locator('[data-team-card]').evaluateAll(els=>els.map(e=>e.getAttribute('data-team-card')));
  const move=async(person,team)=>{await page.locator(`[data-move-person="${person}"]`).click();await page.locator('dialog [name=team]').selectOption(team);await page.getByRole('button',{name:'Move person',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});};
  if(width===1280){await page.locator(`[data-move-person="${riley}"]`).dragTo(page.locator(`[data-team-card="${teams[0]}"] .drop-person`));await page.waitForSelector(`[data-team-card="${teams[0]}"] [data-move-person="${riley}"]`);}else await move(riley,teams[0]);
  await move('demo-staff-1',teams[1]);await move('demo-staff-3',teams[0]);await move('demo-staff-3',teams[1]);
  assert((await page.locator(`[data-team-card="${teams[0]}"] .skill-list`).innerText()).includes('House'));
  assert(!(await page.locator(`[data-team-card="${teams[1]}"] .skill-list`).innerText()).includes('House'));
  assert.equal(await page.locator(`[data-lead-team="${teams[0]}"]`).inputValue(),riley);
  await check('Daily team-up');await page.screenshot({path:`../roster-team-up-${width}.png`,fullPage:true});
  await page.locator('[data-date-shift="1"]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-team-card]').length===0);await page.locator('#copy-teams').click();await page.waitForFunction(()=>document.querySelectorAll('[data-team-card]').length===2);assert.equal(await page.locator('[data-team-card] [data-move-person]').count(),3);
  await page.evaluate(({today,HOUSE,AIRBNB,JUNK})=>{const data=JSON.parse(sessionStorage.getItem('livo-admin-demo'));const b=data.bookings[0];data.bookings=[{...b,id:'job-house',kind:'booking',status:'confirmed',visit_date:today,visit_time:'Morning',session:'Morning',team_id:null,admin_service_id:HOUSE,customer_name:'House Customer'},{...b,id:'job-airbnb',kind:'booking',status:'confirmed',visit_date:today,visit_time:'Agree a visit time',session:null,team_id:null,admin_service_id:AIRBNB,customer_name:'Airbnb Customer'},{...b,id:'job-junk',kind:'booking',status:'confirmed',visit_date:today,visit_time:'Late Turnover',session:'Afternoon',team_id:null,admin_service_id:JUNK,customer_name:'Junk Customer'},{...b,id:'job-extra',kind:'booking',status:'confirmed',visit_date:today,visit_time:'Morning',session:'Morning',team_id:null,admin_service_id:HOUSE,customer_name:'Extra Customer'}];sessionStorage.setItem('livo-admin-demo',JSON.stringify(data));const state=JSON.parse(sessionStorage.getItem('livo-admin-roster-v2'));state.blocks.push({date:today,scope:'all',team_id:null,session:'Morning',blocked:true,internal_note:'Migrated private entry instructions'});sessionStorage.setItem('livo-admin-roster-v2',JSON.stringify(state));},{today,HOUSE,AIRBNB,JUNK});
  await page.goto(base+'/admin/schedule?demo=1');await page.waitForSelector('[data-schedule-team]');
  assert.equal(await page.locator('.team-session-head > div').count(),4);assert.equal(await page.getByText('Teams available',{exact:true}).count(),0);
  assert((await page.locator('.team-session-head').innerText()).includes('5:00 – 8:00 pm'));
  await page.locator('[data-cell-block=all][data-session=Morning]').first().click();await page.waitForFunction(()=>!document.querySelector('[data-schedule-team] [data-session=Morning]').classList.contains('session-blocked'));
  const assign=async(id,session,team)=>{await page.locator(`[data-assign-job="${id}"]`).first().click();if(session)await page.locator('dialog [name=session]').selectOption(session);if(id==='job-house'){const options=await page.locator('dialog [name=team] option').allTextContents();assert(options.some(s=>s.includes('Team One')));assert(!options.some(s=>s.includes('Team Two')));await check('Assignment panel');}await page.locator('dialog [name=team]').selectOption(team);await page.getByRole('button',{name:'Save assignment',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});};
  await assign('job-house',null,teams[0]);await page.waitForSelector(`.schedule-job[data-assign-job="job-house"]`);
  const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('livo-admin-demo')).bookings.find(b=>b.id==='job-house'));assert.equal(saved.crew_lead_id,riley);
  await page.locator('[data-assign-job="job-extra"]').first().click();assert.equal(await page.locator('dialog [name=team] option').count(),1);await page.locator('dialog [data-close]').click();
  await assign('job-airbnb','Midday',teams[0]);await assign('job-junk','Afternoon',teams[1]);
  const evening=()=>page.locator(`[data-schedule-team="${teams[0]}"] [data-cell-block][data-session=Evening]`);
  await evening().click();await page.waitForFunction(id=>document.querySelector(`[data-schedule-team="${id}"] [data-session=Evening]`).classList.contains('session-blocked'),teams[0]);await evening().click();
  await page.locator(`[data-schedule-team="${teams[0]}"] [data-cell-note][data-session=Evening]`).click();await page.locator('dialog textarea').fill('Private team note');await page.getByRole('button',{name:'Save note',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  await page.locator(`[data-team-day-block="${teams[1]}"]`).click();await page.waitForFunction(id=>document.querySelectorAll(`[data-schedule-team="${id}"] .session-blocked`).length===4,teams[1]);
  assert.equal(await page.locator('.schedule-job[data-assign-job="job-junk"]').count(),1); // block keeps existing job
  await page.locator('[data-global-block]').click();for(const box of await page.locator('dialog [name=sessions]').all())await box.uncheck();await page.locator('dialog [name=sessions][value=Evening]').check();await page.getByRole('button',{name:'Save blocks',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  assert.equal(await page.locator('[data-session=Evening].session-blocked').count(),2);
  await page.locator('#roster-service-filter').selectOption(HOUSE);await page.waitForFunction(()=>document.querySelectorAll('.schedule-job').length===1);assert.equal(await page.locator('.schedule-job[data-assign-job="job-house"]').count(),1);
  await page.locator('#roster-service-filter').selectOption('');await page.waitForFunction(()=>document.querySelectorAll('.schedule-job').length===3);
  await check('Schedule day');await page.screenshot({path:`../roster-schedule-${width}.png`,fullPage:true});
  if(width===1280){await page.locator('[data-schedule-view=week]').click();await page.waitForFunction(()=>document.querySelectorAll('[data-schedule-day]').length===7);await check('Schedule week');}else assert(await page.locator('[data-schedule-view=week]').isDisabled());
  await page.goto(base+'/admin/people?demo=1');await page.waitForSelector('[data-person-card]');assert((await page.locator(`[data-person-card="${riley}"] footer`).innerText()).includes('1 days worked'));await page.locator(`[data-toggle-person="${riley}"]`).click();await page.waitForFunction(()=>document.getElementById('feedback').textContent.includes('Reassign booked jobs'));assert.equal(await page.locator(`[data-toggle-person="${riley}"]`).getAttribute('aria-checked'),'true');await check('People with photo and skills');
  await page.goto(base+'/admin/bookings/detail?id=job-house&demo=1');await page.waitForSelector('#booking-team-summary');await check('Booking team controls');
  assert.deepEqual(errors,[]);await context.close();
 }
 const context=await browser.newContext();const path=require('node:path');const files=fs.readdirSync('dist',{recursive:true}).filter(f=>f.endsWith('index.html'));for(const f of files){const route='/'+f.replaceAll(path.sep,'/').replace(/index\.html$/,'');assert.equal((await context.request.get(base+route)).status(),200,route);}await context.close();await browser.close();console.log(JSON.stringify({pages:files.length,checks:results},null,2));
})().catch(e=>{console.error(e);process.exit(1);});
