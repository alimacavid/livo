// Filled controls only; no applications or uploads are submitted.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const base=process.env.PUBLIC_BASE||'http://127.0.0.1:4342';
const artifact=process.env.LIVO_ARTIFACT_DIR||'..';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {for(const width of [1440,390]) {
  const context=await browser.newContext({viewport:{width,height:844}});
  await context.route('**/*',route=>new URL(route.request().url()).origin===new URL(base).origin?route.continue():route.abort());
  const page=await context.newPage(),errors=[];page.on('pageerror',e=>errors.push(e.message));
  await page.goto(base+'/careers');
  // Hide Netlify's external review drawer in the isolated test browser only.
  await page.addStyleTag({content:'[data-netlify-deploy-id]{display:none!important}'});
  const check=async()=>{
   await page.addScriptTag({path:process.env.LIVO_AXE_PATH||'../audit-axe.min.js'});
   assert.deepEqual(await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))),[]);
   assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  };
  await check();
  const form=page.locator('#careers-form');
  for(const [name,value]of Object.entries({name:'Fixture only',phone:'6045550199',email:'fixture@example.com',city:'Coquitlam'}))await form.locator(`[name=${name}]`).fill(value);
  await page.locator('[data-start-choice=now]').click();await page.locator('[data-step-next]').click();
  await page.locator('[data-all=days]').click();await page.locator('[data-all=sessions]').click();
  await page.locator('[data-bool=has_vehicle][data-value=false]').click();await page.locator('[data-bool=has_drivers_license][data-value=false]').click();
  await page.waitForTimeout(250);await check();
  for(let i=0;i<16;i++) {
   await page.keyboard.press('Shift+Tab');await page.waitForTimeout(100);
   const focused=await page.evaluate(()=>{
    const e=document.activeElement,r=e.getBoundingClientRect(),hit=document.elementFromPoint(r.x+r.width/2,r.y+r.height/2);
    return {text:e.textContent,covered:!e.contains(hit),tag:e.tagName};
   });
   assert.equal(focused.covered,false,JSON.stringify(focused));
   if(focused.text==='Sun')await page.screenshot({path:`${artifact}/live-fixes-careers-focus-${width}.png`,fullPage:false});
  }
  await page.locator('[data-step-next]').click();await page.waitForTimeout(500);await check();
  assert.deepEqual(errors,[]);await context.close();
  console.log('PASS',width,'all careers steps axe/overflow, 16 reverse-tab targets unobscured, no submission');
 }}finally{await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
