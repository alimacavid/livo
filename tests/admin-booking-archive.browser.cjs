// Isolated session fixtures only. External requests are blocked, including Supabase.
const fs=require('node:fs'),assert=require('node:assert/strict');
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE);
const base=process.env.ADMIN_BASE||'http://127.0.0.1:4342';
(async()=>{
const browser=await chromium.launch({channel:'chrome',headless:true});
for(const width of [1440,390]){
 const context=await browser.newContext({viewport:{width,height:1000},acceptDownloads:true}),errors=[],external=[];
 await context.route('**/*',r=>{const u=new URL(r.request().url());if(u.origin===new URL(base).origin)return r.continue();external.push(u.hostname);return r.abort()});
 const template=JSON.parse(fs.readFileSync('tests/fixtures/booking-live-row.json','utf8'));
 const rows=[['one','Alex Example','2026-01-01','pending'],['two','Bea Example','2026-02-01','completed'],['three','Cam Example','2099-02-01','cancelled'],['future','Future Example','2099-03-01','pending']].map(([id,customer_name,visit_date,status])=>({...template,id,customer_name,visit_date,status,kind:'booking'}));
 await context.addInitScript(rows=>{if(window!==top||!/^https?:$/.test(location.protocol))return;if(!sessionStorage.getItem('livo-admin-demo'))sessionStorage.setItem('livo-admin-demo',JSON.stringify({bookings:rows,customers:[],staff:[],places:[],details:[]}))},rows);
 const page=await context.newPage();page.on('pageerror',e=>errors.push(e.message));
 await page.goto(base+'/admin/bookings/?demo=1&tab=past');await page.waitForSelector('[data-archive-booking="one"]');
 await page.locator('[data-archive-booking="one"]').click();await page.getByText('Booking archived. History kept.',{exact:true}).waitFor();
 assert.equal(await page.locator('#results article').count(),1);
 await page.locator('#select-all-past').check();await page.locator('#archive-selected').click();await page.getByText('1 booking archived. History kept.',{exact:true}).waitFor();
 assert.equal(await page.locator('#results article').count(),0);
 await page.getByRole('button',{name:'Cancelled',exact:true}).click();await page.locator('#select-all-past').check();await page.locator('#archive-selected').click();
 await page.getByRole('button',{name:'Archive',exact:true}).click();await page.waitForSelector('#archive-search:not([hidden])');
 assert.equal(await page.locator('#results article').count(),3);
 await page.locator('#archive-search').fill('Alex');await page.waitForFunction(()=>document.querySelectorAll('#results article').length===1);assert.equal(await page.locator('#results article').count(),1);
 await page.locator('#archive-search').press('Escape');
 const [download]=await Promise.all([page.waitForEvent('download'),page.locator('#export-archive').click()]);
 const csv=fs.readFileSync(await download.path(),'utf8');assert(csv.includes('Alex Example'));assert(!csv.includes('Bea Example'));assert(csv.includes('"date","customer","service","total","status","paid"'));
 await page.locator('#archive-search').fill('');
 await page.getByRole('button',{name:'Oldest first',exact:true}).click();await page.reload();await page.waitForSelector('#export-archive');
 assert.equal(await page.locator('[data-sort="oldest"]').getAttribute('aria-pressed'),'true');
 await page.locator('#select-all-past').check();
 await page.addScriptTag({path:'../audit-axe.min.js'});
 const audit=async()=>{
 const violations=await page.evaluate(async()=> (await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations);
 assert.deepEqual(violations.map(v=>({id:v.id,nodes:v.nodes.map(n=>n.target)})),[]);
 assert(await page.evaluate(()=>document.documentElement.scrollWidth<=innerWidth));};
 await audit();await page.screenshot({path:`../admin-archive-${width}.png`,fullPage:true});
 await page.locator('#bulk-actions summary').click();await page.locator('#remove-selected').click();
 assert.match(await page.locator('dialog').innerText(),/Only for test bookings. Real jobs should be archived \(keep 6 years\)/);
 await page.locator('dialog input').fill('delete');assert(await page.locator('dialog [value="confirm"]').isDisabled());
 await audit();await page.screenshot({path:`../admin-archive-delete-warning-${width}.png`,fullPage:true});
 await page.locator('dialog [value="back"]').click();
 await page.locator('#archive-selected').click();await page.getByText('3 bookings restored.',{exact:true}).waitFor();
 assert.equal(await page.locator('#results article').count(),0);
 await page.getByRole('button',{name:'Past',exact:true}).click();assert.equal(await page.locator('#results article').count(),2);
 await page.screenshot({path:`../admin-archive-past-${width}.png`,fullPage:true});
 await page.goto(base+'/admin/bookings/detail/?demo=1&id=one');await page.locator('[data-archive-booking="one"]').click();await page.getByText('Booking archived. History kept.',{exact:true}).waitFor();
 assert.equal(await page.locator('[data-restore-booking="one"]').count(),1);
 await page.locator('[data-restore-booking="one"]').click();await page.getByText('Booking restored.',{exact:true}).waitFor();
 const saved=await page.evaluate(()=>JSON.parse(sessionStorage.getItem('livo-admin-demo')).bookings);
 for(const old of rows){const actual=saved.find(b=>b.id===old.id);assert.deepEqual({...actual,archived_at:undefined},{...old,archived_at:undefined});}
 assert.deepEqual(errors,[]);assert(external.every(host=>host==='app.netlify.com'));
 console.log(`PASS archive ${width}px: single/bulk archive+restore, unchanged history, search/sort persistence, filtered CSV, test-only typed deletion warning, axe/overflow, no customer/network writes`);
 await context.close();
}
await browser.close();
})().catch(e=>{console.error(e);process.exit(1)});
