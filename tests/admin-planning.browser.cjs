// Fixture only. External requests are blocked; no live writes.
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE || 'playwright');
const fs=require('node:fs'), assert=require('node:assert/strict');
const base=process.env.ADMIN_BASE || 'http://127.0.0.1:4330';
const HOUSE='house-cleaning/regular-cleaning', MOVE='move-cleaning/move-in-move-out-cleaning';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 for(const width of [1280,390]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('https://**/*',r=>r.abort());
  const page=await context.newPage(), errors=[]; page.on('pageerror',e=>errors.push(e.message));
  const axe=async()=>{await page.addScriptTag({content:fs.readFileSync(process.env.LIVO_AXE_PATH || '../audit-axe.min.js','utf8')});const result=await page.evaluate(async()=>({overflow:document.documentElement.scrollWidth>innerWidth, violations:(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)}))}));assert(!result.overflow);assert.deepEqual(result.violations,[]);};
  await page.goto(base+'/admin/people?demo=1'); await page.waitForSelector('#add-person');
  await page.locator('#add-person').click();assert.equal(await page.locator('dialog [name=skills]').count(),7); await page.locator('dialog [data-close]').click();
  await page.locator('[data-edit-person="demo-staff-1"]').click();await page.locator('dialog [name=skills][value=house]').check();await page.getByRole('button',{name:'Save person',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  await page.locator('#skill-settings').click();await page.locator('[data-edit-skill=house]').click();await page.locator('dialog[open]').last().locator('[name=name]').fill('Home cleaning');await page.getByRole('button',{name:'Save skill',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});assert((await page.locator('[data-person-card="demo-staff-1"] .skill-list').innerText()).includes('Home cleaning'));
  await page.locator('#skill-settings').click();await page.locator('[data-add-skill]').click();await page.locator('dialog[open]').last().locator('[name=name]').fill('Specialist');await page.locator(`dialog [name=services][value="${MOVE}"]`).check();await page.getByRole('button',{name:'Save skill',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  await page.goto(base+'/admin/team-up?demo=1');await page.waitForSelector('#add-team');
  const date=await page.locator('#roster-date').inputValue();
  await page.locator('#add-team').click();await page.locator('dialog [name=name]').fill('Planning team');await page.locator('dialog [name=vehicle]').fill('Minivan');await page.locator('dialog [name=members][value="demo-staff-1"]').check();await page.locator('dialog [name=lead]').selectOption('demo-staff-1');await axe();await page.getByRole('button',{name:'Save team',exact:true}).click();await page.waitForSelector('dialog',{state:'detached'});
  const team=await page.locator('[data-team-card]').getAttribute('data-team-card');
  await page.evaluate(({date,team,HOUSE,MOVE})=>{const data=JSON.parse(sessionStorage.getItem('livo-admin-demo')), b=data.bookings[0];data.bookings=[{...b,id:'plan-one',kind:'booking',status:'confirmed',visit_date:date,visit_time:'Morning',session:'Morning',team_id:null,session_length:2,admin_service_id:MOVE,customer_name:'Alex Example',address:'123 Street, Burnaby'},{...b,id:'plan-two',kind:'booking',status:'confirmed',visit_date:date,visit_time:'Midday',session:'Midday',team_id:null,session_length:1,admin_service_id:HOUSE,customer_name:'Sam Example'},{...b,id:'plan-three',kind:'booking',status:'confirmed',visit_date:date,visit_time:'Agree a visit time',session:null,team_id:null,session_length:1,admin_service_id:HOUSE,customer_name:'Casey Example'}];sessionStorage.setItem('livo-admin-demo',JSON.stringify(data));const state=JSON.parse(sessionStorage.getItem('livo-admin-roster-v2'));state.service_lengths[MOVE]=2;sessionStorage.setItem('livo-admin-roster-v2',JSON.stringify(state));},{date,team,HOUSE,MOVE});
  await page.reload();await page.waitForSelector('[data-plan-job="plan-one"]');assert((await page.locator('[data-plan-job="plan-one"]').innerText()).includes('2 session'));assert(!(await page.locator('[data-plan-job="plan-one"]').innerText()).includes('Example'));await axe();
  if(width===1280) {await page.locator('[data-plan-job="plan-one"]').dragTo(page.locator('[data-team-card] header'));} else {await page.locator('[data-plan-job="plan-one"]').click();await page.locator('dialog [name=team]').selectOption(team);await page.getByRole('button',{name:'Save assignment',exact:true}).click();}
  await page.waitForSelector('[data-plan-job="plan-one"].planning-assigned');
  await page.locator('[data-plan-job="plan-two"]').click();assert((await page.locator('.assignment-reasons').innerText()).includes('already has'));assert.equal(await page.locator('dialog [name=team] option').count(),1);await page.locator('dialog [data-close]').click();
  await page.locator('[data-plan-job="plan-three"]').click();await page.locator('dialog [name=session]').selectOption('Afternoon');await page.locator('dialog [name=team]').selectOption(team);await axe();await page.getByRole('button',{name:'Save assignment',exact:true}).click();await page.waitForSelector('[data-plan-job="plan-three"].planning-assigned');
  await page.screenshot({path:`../planning-final-${width}.png`,fullPage:true}); assert.deepEqual(errors,[]);await context.close();console.log('PASS planning board',width,'skills/settings, atomic team form, job assignment, conflict feedback, axe and overflow');
 }
 await browser.close();
})().catch(e=>{console.error(e);process.exit(1);});
