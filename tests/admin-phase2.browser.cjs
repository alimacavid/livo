// Fixture-only browser checks. Block every external API request.
const { chromium } = require(process.env.LIVO_PLAYWRIGHT_MODULE || 'playwright');
const fs = require('node:fs'), assert = require('node:assert/strict');
const base = process.env.ADMIN_BASE || 'http://127.0.0.1:4329';
const axe = fs.readFileSync(process.env.LIVO_AXE_PATH || '../audit-axe.min.js', 'utf8');
(async () => {
  const browser = await chromium.launch({ channel: 'chrome', headless: true });
  const results = [];
  for (const width of [1280, 390]) {
    const context = await browser.newContext({ viewport: { width, height: 900 } });
    await context.route('https://**/*', route => route.abort());
    const page = await context.newPage(), errors = [];
    page.on('pageerror', e => errors.push(e.message));
    const check = async label => {
      await page.waitForTimeout(650); // Sample final contrast after step transitions.
      await page.addScriptTag({ content: axe });
      const result = await page.evaluate(async () => ({ overflow: document.documentElement.scrollWidth > innerWidth, violations: (await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } })).violations.map(v => ({ id: v.id, targets: v.nodes.map(n => n.target) })) }));
      assert.equal(result.overflow, false, label + ' horizontal overflow');
      assert.deepEqual(result.violations, [], label + ' axe violations'); results.push({ label, width, ...result });
    };
    await page.goto(base + '/admin/schedule?demo=1');
    await page.waitForSelector('[data-slot]');
    assert.equal(await page.locator('[data-slot]').count(), width < 761 ? 7 : 49);
    assert.equal(await page.locator('[name=teams_available]').inputValue(), '1');
    assert.equal(await page.locator('[name=teams_available]').count(), 1);
    assert.equal(await page.locator('.day-block-actions button').count(), width < 761 ? 3 : 21);
    assert((await page.locator('[data-slot]').allTextContents()).every(text => /of 1 booked/.test(text)));
    await check('schedule');
    await page.locator('[data-slot]').first().click();
    await page.waitForSelector('dialog[open]');
    await page.getByRole('button', { name: 'Increase capacity' }).click();
    assert.equal(await page.locator('dialog input[name=capacity]').inputValue(), '2');
    await page.locator('dialog textarea').fill('Internal-only gate note');
    await page.locator('dialog input[name=blocked]').uncheck();
    await check('slot panel');
    await page.getByRole('button', { name: 'Save window', exact: true }).click();
    await page.waitForSelector('dialog', { state: 'detached' });
    const firstDate = await page.locator('[data-slot]').first().getAttribute('data-day');
    const cell = window => page.locator(`[data-slot="${window}"][data-day="${firstDate}"]`);
    const setTeams = async value => {
      await page.locator('[name=teams_available]').fill(String(value));
      await page.getByRole('button', { name: 'Save teams', exact: true }).click();
      await page.waitForFunction(n => JSON.parse(sessionStorage.getItem('livo-demo-schedule')).settings.teams_available === n, value);
      await page.waitForFunction(n => document.querySelector('[data-slot="Midday"]').textContent.includes(`of ${n} booked`), value);
    };
    await setTeams(3);
    assert((await cell('Morning').innerText()).includes('of 2 booked')); // override stays 2
    assert((await page.locator('[data-slot]:not([data-slot=Morning])').allTextContents()).every(text => /of 3 booked/.test(text)));
    await setTeams(1);
    for (const period of ['morning', 'afternoon', 'day']) {
      await page.locator(`[data-block-period="${period}"][data-block-date="${firstDate}"]`).click();
      await page.waitForFunction(({ period, date }) => {
        const target = period === 'morning' ? 'Morning' : period === 'afternoon' ? 'Afternoon' : 'Agree a visit time';
        return document.querySelector(`[data-slot="${target}"][data-day="${date}"]`).classList.contains('slot-blocked');
      }, { period, date: firstDate });
      assert.equal(await page.locator('dialog').count(), 0); // exactly one tap, no confirmation
      if (period !== 'day') assert(!(await cell('Midday').getAttribute('class')).includes('slot-blocked'));
    }
    assert.equal(await page.locator('.schedule-day').first().locator('.slot-blocked').count(), 7);
    const rule = await page.evaluate(date => JSON.parse(sessionStorage.getItem('livo-demo-schedule')).rules.find(r => r.date === date && r.time_window === 'Morning'), firstDate);
    assert.equal(rule.capacity, 2); assert.equal(rule.internal_note, 'Internal-only gate note');
    await cell('Morning').click();
    await page.locator('dialog input[name=blocked]').uncheck();
    await page.locator('dialog input[name=capacity]').fill('');
    await page.getByRole('button', { name: 'Save window', exact: true }).click();
    await page.waitForSelector('dialog', { state: 'detached' });
    assert((await cell('Morning').innerText()).includes('of 1 booked'));
    await setTeams(2);
    assert((await cell('Morning').innerText()).includes('of 2 booked')); // null inherits team count
    assert(!(await cell('Morning').getAttribute('class')).includes('slot-blocked'));
    assert((await cell('Afternoon').getAttribute('class')).includes('slot-blocked'));
    const firstDay = await page.locator('[data-slot]').first().getAttribute('data-day');
    await page.locator('[data-shift="1"]').click();
    await page.waitForFunction(day => document.querySelector('[data-slot]')?.getAttribute('data-day') !== day, firstDay);
    await page.locator('[data-today]').click();
    await page.goto(base + '/admin/team?demo=1'); await page.waitForSelector('#add-staff'); await check('team');
    await page.locator('#add-staff').click();
    await page.locator('dialog [name=name]').fill('Test Staff');
    await page.locator('dialog [name=phone]').fill('6045550199');
    await page.locator('dialog [name=role]').selectOption('crew');
    await check('team editor');
    await page.getByRole('button', { name: 'Save staff' }).click();
    await page.waitForSelector('dialog', { state: 'detached' });
    await page.getByRole('button', { name: 'Edit Test Staff', exact: true }).click();
    await page.locator('dialog [name=active]').uncheck();
    await page.getByRole('button', { name: 'Save staff' }).click();
    await page.waitForSelector('dialog', { state: 'detached' });
    assert((await page.locator('article').last().innerText()).includes('Inactive'));
    await page.goto(base + '/admin/bookings/detail?id=demo-1&demo=1'); await page.waitForSelector('#text-crew'); await check('booking admin');
    await page.locator('#text-crew').click(); await page.waitForSelector('dialog[open]'); await check('crew preview');
    assert((await page.locator('.sms-preview').innerText()).includes('Reply OK to confirm.'));
    await page.getByRole('button', { name: 'Simulate send' }).click(); await page.waitForSelector('dialog', { state: 'detached' });
    assert((await page.locator('#crew-last-sent').innerText()).includes('Simulated'));
    // Seed future rules: all windows blocked tomorrow, Morning full the day after.
    const { tomorrow, after } = await page.evaluate(() => {
      const now = new Date(), key = d => [d.getFullYear(), String(d.getMonth()+1).padStart(2,'0'), String(d.getDate()).padStart(2,'0')].join('-');
      now.setDate(now.getDate()+1); const tomorrow = key(now); now.setDate(now.getDate()+1); const after = key(now);
      const rules = ['Morning','Midday','Afternoon'].map(time_window => ({ date: tomorrow, time_window, capacity: null, blocked: true, internal_note: 'PRIVATE REASON' }));
      rules.push({ date: after, time_window: 'Morning', capacity: null, blocked: false, internal_note: 'SECRET COUNT' });
      const snapshot = JSON.parse(sessionStorage.getItem('livo-admin-demo'));
      snapshot.bookings.push({ ...snapshot.bookings[0], id: 'demo-full-next-day', kind: 'booking', status: 'confirmed', visit_date: after, visit_time: 'Morning' });
      sessionStorage.setItem('livo-admin-demo', JSON.stringify(snapshot));
      sessionStorage.setItem('livo-demo-schedule', JSON.stringify({ rules, settings: { teams_available: 1 } }));
      sessionStorage.setItem('livo-book-resume', JSON.stringify({ seg: 'residential', div: 'house-cleaning', sub: 'regular-cleaning', tier: '1bed', fullBathrooms: 1, halfBathrooms: 0, date: after, time: 'Midday', c: { name: 'Test User', phone:'6045550199', email:'test@example.com', city:'Coquitlam', address:'100 Test St' } }));
      return { tomorrow, after };
    });
    await page.goto(base + '/book?resume=1'); await page.waitForSelector('#c-name');
    await page.locator('#bk-back').click(); await page.waitForSelector('[data-time="Morning"]');
    await page.waitForFunction(() => !document.querySelector('[role=status]')?.textContent.includes('Checking availability'));
    assert(await page.locator('[data-time=Morning]').isDisabled());
    assert((await page.locator('[data-time=Morning]').innerText()).includes('Unavailable'));
    assert.equal(await page.locator('[data-time=Midday]').isDisabled(), false);
    assert(!(await page.locator('#bk-view').innerText()).includes('SECRET')); await check('public time windows');
    await page.locator('[data-back-date]').click(); await page.waitForSelector('[data-date]');
    assert(await page.locator(`[data-date="${tomorrow}"]`).isDisabled());
    assert.equal(await page.locator(`[data-date="${after}"]`).isDisabled(), false); await check('public date picker');
    assert.deepEqual(errors, []); await context.close();
  }
  // Every generated page must serve successfully (not the SPA's fallback page).
  const context = await browser.newContext(); const page = await context.newPage();
  const path = require('node:path');
  const files = fs.readdirSync('dist', { recursive: true }).filter(f => f.endsWith('index.html'));
  for (const file of files) { const route = '/' + file.replaceAll(path.sep, '/').replace(/index\.html$/, ''); const response = await page.request.get(base + route); assert.equal(response.status(), 200, route); }
  await context.close(); await browser.close();
  console.log(JSON.stringify({ pages: files.length, checks: results }, null, 2));
})().catch(error => { console.error(error); process.exit(1); });
