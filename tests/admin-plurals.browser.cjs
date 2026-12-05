// Example-data mode only: no live customer/booking/people reads or writes.
const assert=require('node:assert/strict');
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const base=process.env.ADMIN_BASE||'http://127.0.0.1:4342';
(async()=>{
 const browser=await chromium.launch({channel:'chrome',headless:true});
 try {for(const width of [1440,390]) {
  const context=await browser.newContext({viewport:{width,height:900}});
  await context.route('**/*',r=>new URL(r.request().url()).origin===new URL(base).origin?r.continue():r.abort());
  const p=await context.newPage();
  await p.goto(base+'/admin/customers?demo=1');await p.locator('#search').fill('Jamie');await p.waitForTimeout(400);
  assert.equal(await p.locator('#result-count').innerText(),'1 customer');assert((await p.locator('#results').innerText()).includes('1 request'));
  await p.screenshot({path:`${process.env.LIVO_ARTIFACT_DIR||'..'}/live-fixes-crm-${width}.png`,fullPage:true});
  await p.goto(base+'/admin/bookings?demo=1');await p.locator('#archive-search').fill('Jamie');await p.waitForTimeout(400);
  assert((await p.locator('#result-count').innerText()).startsWith('1 result ·'));
  assert((await p.locator('[role=status]').allTextContents()).some(t=>t.startsWith('1 result. Use arrow keys')));
  assert(await p.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));
  await context.close();console.log('PASS',width,'CRM/customer request, booking list and suggestion singular counts');
 }} finally {await browser.close();}
})().catch(e=>{console.error(e);process.exit(1)});
