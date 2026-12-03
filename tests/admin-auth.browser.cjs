// Auth is fully intercepted: no real sign-in, logout or database mutation.
const assert = require("node:assert/strict");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE ||
    "../validation/browser-runtime/node_modules/playwright",
);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4329";
const key = "livo-admin-auth";
const user = {
  id: "00000000-0000-4000-8000-000000000001",
  aud: "authenticated",
  role: "authenticated",
  email: "admin@example.com",
  app_metadata: { role: "admin" },
  user_metadata: {},
  created_at: new Date().toISOString(),
};
const token =
  Buffer.from(JSON.stringify({ alg: "HS256", typ: "JWT" })).toString(
    "base64url",
  ) +
  "." +
  Buffer.from(
    JSON.stringify({
      sub: user.id,
      role: "authenticated",
      exp: Math.floor(Date.now() / 1000) + 3600,
      app_metadata: user.app_metadata,
    }),
  ).toString("base64url") +
  ".signature";
const session = {
  access_token: token,
  refresh_token: "test-refresh",
  expires_in: 3600,
  expires_at: Math.floor(Date.now() / 1000) + 3600,
  token_type: "bearer",
  user,
};
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LIVO_CHROME_PATH
      ? { executablePath: process.env.LIVO_CHROME_PATH }
      : {}),
  });
  // No session: every admin route must retain its destination through login.
  for (const target of ['/admin', '/admin/people', '/admin/team-up?date=2026-12-04', '/admin/schedule', '/admin/bookings', '/admin/bookings/new', '/admin/bookings/detail?id=example', '/admin/customers', '/admin/customers/detail?phone=example', '/admin/team']) {
    const context = await browser.newContext();
    await context.route('https://**/*', r => r.abort());
    const page = await context.newPage();
    await page.goto(base + target);
    await page.waitForURL(/\/admin\/login\?next=/);
    assert.equal(new URL(page.url()).searchParams.get('next'), target);
    await context.close();
  }
  for (const role of ['admin', 'customer']) {
    const context = await browser.newContext();
    const target = '/admin/team-up?date=2026-12-04';
    const signedUser = {...user, app_metadata:{role}};
    let signedIn = false;
    await context.route('https://dlzmkkmnmrbvxoazzbpi.supabase.co/**', r => {
      const url = new URL(r.request().url());
      let body = [];
      if (url.pathname === '/auth/v1/token') {signedIn = true; body = {...session, user:signedUser};}
      else if (url.pathname === '/auth/v1/user') body = signedIn ? signedUser : {msg:'No session'};
      else if (url.pathname === '/auth/v1/logout') return r.fulfill({status:204,body:''});
      return r.fulfill({status:200,contentType:'application/json',body:JSON.stringify(body)});
    });
    const page=await context.newPage();await page.goto(base+target);await page.waitForURL(/\/admin\/login\?next=/);
    await page.getByLabel('Email',{exact:true}).fill(user.email);await page.getByLabel('Password',{exact:true}).fill('test-password');await page.getByRole('button',{name:'Sign in',exact:true}).click();
    await page.waitForURL(role === 'admin' ? base+target : base+'/');
    if (role === 'admin') {
      await page.waitForSelector('#add-team');
      await page.goto(base+'/admin/login?next='+encodeURIComponent(target)); await page.waitForURL(base+target);
    }
    await context.close();
  }
  console.log('PASS anonymous admin redirects, return destination, non-admin home redirect');
  for (const width of [390, 1280])
    for (const remember of [true, false]) {
      const context = await browser.newContext({
        viewport: { width, height: 844 },
      });
      let logouts = 0,
        failLogout = false;
      const intercept = async (context) =>
        context.route("https://dlzmkkmnmrbvxoazzbpi.supabase.co/**", (r) => {
          const url = new URL(r.request().url());
          let status = 200,
            body = [];
          if (url.pathname === "/auth/v1/token") {
            assert.equal(r.request().method(), "POST");
            assert.equal(r.request().postDataJSON().email, user.email);
            body = session;
          } else if (url.pathname === "/auth/v1/logout") {
            assert.equal(url.searchParams.get("scope"), "local");
            logouts++;
            status = failLogout ? 500 : 204;
            body = failLogout ? { msg: "Temporary failure" } : null;
          } else if (url.pathname === "/auth/v1/user") body = user;
          else assert.equal(r.request().method(), "GET");
          return r.fulfill({
            status,
            contentType: "application/json",
            body: body === null ? "" : JSON.stringify(body),
          });
        });
      await intercept(context);
      const page = await context.newPage();
      const errors = [];
      page.on("pageerror", (e) => errors.push(e.message));
      await page.goto(base + "/admin/login");
      const form = page.locator("form#login-form");
      await form.waitFor();
      assert.equal(
        await form.locator("input[name=email]").getAttribute("autocomplete"),
        "username",
      );
      assert.equal(
        await form.locator("input[name=password]").getAttribute("autocomplete"),
        "current-password",
      );
      assert.equal(await form.locator("button[type=submit]").count(), 1);
      const checkbox = page.getByRole("checkbox", {
        name: "Keep me signed in",
      });
      assert(await checkbox.isChecked());
      await checkbox.setChecked(remember);
      await page.getByLabel("Email", { exact: true }).fill(user.email);
      await page
        .getByLabel("Password", { exact: true })
        .fill("example-test-password");
      await page.getByRole("button", { name: "Sign in", exact: true }).click();
      await page.waitForURL(/\/admin\/?$/);
      await page.locator("#content:not([hidden])").waitFor();
      const stored = await page.evaluate(
        (key) => ({
          local: !!localStorage.getItem(key),
          session: !!sessionStorage.getItem(key),
        }),
        key,
      );
      assert.deepEqual(stored, { local: remember, session: !remember });
      await page.reload();
      await page.locator("#content:not([hidden])").waitFor();
      await page.goto(base + "/admin/login");
      await page.waitForURL(/\/admin\/?$/);
      // A fresh browser context retains persistent storage only, just like a new
      // browser session without session restoration. Never copy sessionStorage.
      const saved = await context.storageState();
      const reopened = await browser.newContext({ storageState: saved });
      await intercept(reopened);
      const fresh = await reopened.newPage();
      await fresh.goto(base + "/admin/login");
      if (remember) await fresh.waitForURL(/\/admin\/?$/);
      else await fresh.locator("#login-form").waitFor();
      await reopened.close();
      if (width === 390) await page.locator(".mobile-more summary").click();
      const logout =
        width === 390
          ? page.locator("[data-signout]")
          : page.locator("#logout");
      await logout.waitFor({ state: "visible" });
      assert.equal(await logout.innerText(), "Log out");
      if (width === 1280) {
        const button = await logout.boundingBox(),
          account = await page.locator(".sidebar-account").boundingBox();
        assert(button.y >= account.y + account.height);
      }
      failLogout = true;
      await logout.click();
      await page
        .getByText("Could not log out. Please try again.", { exact: true })
        .waitFor();
      assert(
        await page.evaluate(
          (key) => !!(localStorage.getItem(key) || sessionStorage.getItem(key)),
          key,
        ),
      );
      failLogout = false;
      await logout.click();
      await page.waitForURL(/\/admin\/login\/?$/);
      await page.locator("#login-form").waitFor();
      assert(logouts >= 2);
      assert(
        await page.evaluate(
          (key) => !localStorage.getItem(key) && !sessionStorage.getItem(key),
          key,
        ),
      );
      assert.deepEqual(errors, []);
      await context.close();
      console.log(
        "PASS",
        width,
        remember ? "persistent session" : "browser session",
        "password-manager fields, reload, login redirect, browser reopen, logout/error",
      );
    }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
