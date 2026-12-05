// Run the production bundle under its production hostname, with ALL traffic
// intercepted. No live website, database, email or SMS request is made.
const { chromium } = require(process.env.LIVO_PLAYWRIGHT_MODULE || 'playwright');
const assert = require('node:assert/strict');
const base = process.env.PUBLIC_BASE || 'http://127.0.0.1:4330';
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const context = await browser.newContext({ viewport: { width: 390, height: 844 } });
  let attempts = 0, submits = 0, fail = true;
  await context.route('**/*', async route => {
    const url = new URL(route.request().url());
    if (url.hostname === 'livoland.com') return route.fulfill({ response: await context.request.get(base + url.pathname + url.search) });
    if (url.pathname === '/rest/v1/rpc/public_session_availability') {
      attempts++;
      if (fail) return route.fulfill({ status: 503, json: { message: 'Unavailable' } });
      const range = route.request().postDataJSON(), rows = [];
      for (let d = new Date(range.p_from + 'T12:00Z'); d.toISOString().slice(0,10) <= range.p_to; d.setUTCDate(d.getUTCDate()+1))
        for (const window of ['Morning','Midday','Afternoon']) rows.push({ date: d.toISOString().slice(0,10), session: window, available: window !== 'Morning', internal_note: 'DO NOT SHOW', count: 7 });
      return route.fulfill({ json: rows });
    }
    if (url.pathname === '/functions/v1/send-booking-confirmation') {
      submits++; return route.fulfill({ status: 409, json: { error: 'That time is no longer available. Please choose another.' } });
    }
    return route.abort();
  });
  const page = await context.newPage(), errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.goto('https://livoland.com/book');
  await page.evaluate(() => {
    const d = new Date(); d.setDate(d.getDate()+2);
    const date = [d.getFullYear(),String(d.getMonth()+1).padStart(2,'0'),String(d.getDate()).padStart(2,'0')].join('-');
    sessionStorage.setItem('livo-book-resume', JSON.stringify({ seg:'residential', div:'house-cleaning', sub:'regular-cleaning', tier:'1bed', fullBathrooms:1, halfBathrooms:0, date, time:'Midday', save:false, c:{ name:'Alex Example', phone:'6045550199', email:'alex@example.com', city:'Coquitlam', address:'100 Test St' } }));
  });
  await page.goto('https://livoland.com/book?resume=1');
  await page.waitForSelector('#c-name'); await page.locator('#bk-back').click();
  await page.waitForSelector('[data-retry-availability]');
  assert(await page.locator('[data-time=Midday]').isDisabled());
  fail = false; await page.locator('[data-retry-availability]').click();
  await page.waitForFunction(() => !document.querySelector('[data-time=Midday]').disabled);
  assert(await page.locator('[data-time=Morning]').isDisabled());
  assert(!(await page.locator('#bk-view').innerText()).includes('DO NOT SHOW'));
  await page.locator('[data-time=Midday]').click();
  await page.locator('#bk-next').click(); await page.waitForSelector('#c-name');
  await page.locator('#bk-next').click(); await page.waitForSelector('#c-address');
  await page.locator('#bk-next').click(); await page.getByRole('button',{name:'Confirm booking',exact:true}).click();
  await page.waitForFunction(() => document.getElementById('bk-err')?.textContent.includes('That time is no longer available'));
  assert.equal(await page.locator('[data-date]').count() > 0, true);
  await page.locator('[data-date]:not([disabled])').first().click();await page.locator('#bk-next').click();await page.waitForSelector('[data-time]');await page.locator('[data-time=Midday]').click();await page.locator('#bk-next').click();await page.waitForSelector('#c-name');assert.equal(await page.locator('#c-name').inputValue(),'Alex Example');assert.equal(await page.locator('#c-phone').inputValue(),'6045550199');assert.equal(await page.locator('#c-email').inputValue(),'alex@example.com');
  assert.equal(submits, 1); assert(attempts >= 3); assert.deepEqual(errors, []);
  console.log('PASS: production availability fails closed, retries, hides private fields, and recovers from a full-slot race.');
  await browser.close();
})().catch(error => { console.error(error); process.exit(1); });
