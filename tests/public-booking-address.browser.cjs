// Full public flow against a built bundle; ALL API/provider calls are mocked.
// The production hostname is intercepted to exercise the real payload path without live writes.
const {chromium}=require(process.env.LIVO_PLAYWRIGHT_MODULE||'playwright');
const assert=require('node:assert/strict'),fs=require('node:fs');
const base=process.env.PUBLIC_BASE||'http://127.0.0.1:4342',mode=process.env.PLACES_TEST_MODE||'google';
const sdk=`window.__calls=[];let sequence=0;window.google={maps:{importLibrary:async()=>({AutocompleteSessionToken:class{constructor(){this.id=++sequence;}},AutocompleteSuggestion:{fetchAutocompleteSuggestions:async r=>{window.__calls.push({...r,sessionToken:r.sessionToken.id});if(r.input==='fail')throw Error('Provider unavailable');await new Promise(resolve=>setTimeout(resolve,r.input==='slow'?600:20));return {suggestions:[{placePrediction:{text:{toString:()=>r.input==='slow'?'Old address':'2789 Shaughnessy St, Port Coquitlam, BC V3C 3A7, Canada'},toPlace:()=>({formattedAddress:'2789 Shaughnessy St, Port Coquitlam, BC V3C 3A7, Canada',addressComponents:[{longText:'1205',types:['subpremise']},{longText:'2789',types:['street_number']},{longText:'Shaughnessy Street',shortText:'Shaughnessy St',types:['route']},{longText:'Port Coquitlam',types:['locality']},{longText:'V3C 3A7',types:['postal_code']},{longText:'Canada',shortText:'CA',types:['country']}],fetchFields:async fields=>{window.__fields=fields;if(window.__failDetails)throw Error('Details unavailable');}})}}]};}}})}};window.__livoAdminPlacesReady();`;
new Function(sdk);
(async()=>{const browser=await chromium.launch({channel:'chrome',headless:true});
for(const width of [1280,390]) {
 const c=await browser.newContext({viewport:{width,height:844}});let sends=[],sdkCalls=0;
 await c.route('**/*',async r=>{const url=new URL(r.request().url());
  if(url.hostname==='livoland.com')return r.fulfill({response:await c.request.get(base+url.pathname+url.search)});
  if(url.hostname==='maps.googleapis.com'){sdkCalls++;return mode==='failure'?r.fulfill({status:503,body:''}):r.fulfill({contentType:'text/javascript',body:sdk});}
  if(url.pathname.endsWith('/rpc/public_session_availability')){const q=r.request().postDataJSON(),rows=[];for(let d=new Date(q.p_from+'T12:00Z');d.toISOString().slice(0,10)<=q.p_to;d.setUTCDate(d.getUTCDate()+1))for(const session of ['Morning','Midday','Afternoon'])rows.push({date:d.toISOString().slice(0,10),session,available:true});return r.fulfill({json:rows});}
  if(url.pathname.endsWith('/functions/v1/send-booking-confirmation')){sends.push(r.request().postDataJSON());return r.fulfill({json:{ref:'MOCK-ONLY'}});}
  return r.abort();
 });
 const p=await c.newPage(),errors=[];p.on('pageerror',e=>errors.push(e.message));
 await p.goto('https://livoland.com/book');
 await p.evaluate(()=>sessionStorage.setItem('livo-book-resume',JSON.stringify({seg:'residential',div:'house-cleaning',sub:'regular-cleaning',tier:'1bed',fullBathrooms:1,halfBathrooms:0,date:'2026-12-17',time:'Morning',save:false,c:{name:'Example Customer',phone:'6045550199',email:'',city:'Coquitlam',address:''}})));
 await p.goto('https://livoland.com/book?resume=1');await p.waitForSelector('#c-name');
 // Remove Netlify's external review drawer in this isolated fixture browser only.
 await p.addStyleTag({content:'[data-netlify-deploy-id]{display:none!important}'});
 const check=async label=>{await p.waitForTimeout(400);await p.addScriptTag({content:fs.readFileSync('../audit-axe.min.js','utf8')});const result=await p.evaluate(async()=>({overflow:document.documentElement.scrollWidth>innerWidth,violations:(await axe.run(document,{runOnly:{type:'tag',values:['wcag2a','wcag2aa','wcag21aa','wcag22aa']}})).violations.map(v=>({id:v.id,targets:v.nodes.map(n=>n.target)}))}));assert(!result.overflow,label);assert.deepEqual(result.violations,[],label);};
 const email=p.locator('#c-email');await email.fill('a');assert(await p.locator('#public-email-domains').isHidden());await email.fill('al');assert.equal(await p.locator('#public-email-domains button').count(),7);assert(await p.locator('#bk-next').isDisabled());await check('Email shortcuts');if(mode==='google')await p.screenshot({path:`../public-address-email-${width}.png`,fullPage:true});
 await p.locator('#public-email-domains button').filter({hasText:'gmail.com'}).click();assert.equal(await email.inputValue(),'al@gmail.com');assert(await p.locator('#public-email-domains').isHidden());
 await email.fill('name.ca');await email.blur();assert((await p.locator('#e-email').innerText()).includes('Check the email address'));assert(await p.locator('#bk-next').isDisabled());
 await email.fill('alex@gmial.com');await email.blur();assert.equal(await email.inputValue(),'alex@gmial.com');assert((await p.locator('#public-email-typo').innerText()).includes('Did you mean alex@gmail.com?'));await p.locator('#public-email-typo button').click();assert.equal(await email.inputValue(),'alex@gmail.com');
 await p.locator('#bk-next').click();await p.waitForSelector('#c-address');await p.waitForTimeout(350);
 const address=p.locator('#c-address'),city=p.locator('#c-city'),postal=p.locator('#c-postal_code'),unit=p.locator('#c-unit');
 await address.fill('27');await p.waitForTimeout(300);assert.equal(sdkCalls,0);
 if(mode==='google'){
  await address.fill('2789');try {await p.waitForSelector('[role=option]',{timeout:6000});} catch(e) {console.log({sdkCalls,errors,status:await p.locator('#public-address-status').innerText()});throw e;}assert.equal(sdkCalls,1);const q=await p.evaluate(()=>window.__calls[0]);assert.deepEqual(q.includedRegionCodes,['ca']);assert.equal(q.locationBias.south,49);assert.equal(q.locationBias.east,-122.2);await check('Address suggestions');await p.screenshot({path:`../public-address-suggestions-${width}.png`,fullPage:true});await address.press('ArrowDown');await address.press('Enter');await p.waitForFunction(()=>document.querySelector('#c-city').value==='Port Coquitlam');assert.equal(await address.inputValue(),'2789 Shaughnessy St');assert.equal(await postal.inputValue(),'V3C 3A7');assert.equal(await unit.inputValue(),'1205');assert.equal(await p.locator('#bk-total').innerText(),'$195');await check('Selected address');await p.screenshot({path:`../public-address-selected-${width}.png`,fullPage:true});
  await city.fill('vancouver');assert((await p.locator('#public-travel-status').innerText()).includes('$35'));assert.equal(await p.locator('#bk-total').innerText(),'$230');await city.fill(' coquitlam ');assert.equal(await p.locator('#bk-total').innerText(),'$195');
 } else {
  await address.fill('2789 Shaughnessy St');if(mode==='failure')await p.waitForFunction(()=>document.querySelector('#public-address-status').textContent.includes('unavailable'));else {await p.waitForTimeout(500);assert.equal(sdkCalls,0);}await unit.fill('1205');await city.fill('Port Coquitlam');await postal.fill('V3C 3A7');
 }
 await address.fill('2789 Shaughnessy St');await city.fill('Toronto');await p.locator('#bk-next').click();
 assert.equal(await p.locator('.bk-review').count(),0);assert((await p.locator('#e-city').innerText()).includes("Sorry, we don't serve Toronto yet"), JSON.stringify({city:await city.inputValue(),error:await p.locator('#e-city').innerText(),heading:await p.locator('#bk-view h1').innerText()}));assert.equal(await p.locator('#e-city a').getAttribute('href'),'#areas');
 await check('Outside service area blocked');await p.screenshot({path:`../live-fixes-book-city-${width}.png`,fullPage:true});
 await city.fill('North  Vancouver');assert.equal(await p.locator('#bk-total').innerText(),'$230');await city.fill('Coquitlam');assert.equal(await p.locator('#bk-total').innerText(),'$195');
 const finalCity=mode==='failure'?'Vancouver':'Port Coquitlam';await city.fill(finalCity);await postal.fill('v3c 3a7');await unit.evaluate(el=>{el.value='1'.repeat(21);el.dispatchEvent(new Event('input',{bubbles:true}));});await p.locator('#bk-next').click();assert((await p.locator('#e-unit').innerText()).includes('20 characters'));await unit.fill('1205');assert.equal(await unit.getAttribute('maxlength'),'20');
 await p.locator('#bk-next').click();await p.waitForSelector('.bk-review');assert((await p.locator('.bk-review').innerText()).includes('#1205 – 2789 Shaughnessy St, '+finalCity));await check('Review');
 await p.getByRole('button',{name:'Confirm booking',exact:true}).click();await p.waitForFunction(()=>document.body.textContent.includes('MOCK-ONLY'));
 assert.equal(sends.length,1);const payload=sends[0];assert.equal(payload.address,'2789 Shaughnessy St');assert.equal(payload.city,finalCity);assert.equal(payload.postal_code,'V3C 3A7');assert.equal(payload.unit,'1205');assert.equal(payload.email,'alex@gmail.com');assert.equal(payload.total,mode==='failure'?230:195);assert.equal(payload.items.find(i=>i.svcName==='Travel fee')?.price||0,mode==='failure'?35:0);assert.deepEqual(errors,[]);
 await c.close();console.log('PASS',width,mode,'email shortcuts/typo/validation, editable address/unit/city/postal, travel, review, payload, axe, overflow; zero live writes');
}await browser.close();})().catch(e=>{console.error(e);process.exit(1)});
