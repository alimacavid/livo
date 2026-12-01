// Read-only UI regression. Auth/REST are intercepted; no live data is accessed.
const fs = require("node:fs"),
  path = require("node:path"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE ||
    "../validation/browser-runtime/node_modules/playwright",
);
const axeSource = fs.readFileSync(
  process.env.LIVO_AXE_PATH ||
    require.resolve(
      "../validation/browser-runtime/node_modules/axe-core/axe.min.js",
    ),
  "utf8",
);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4329";
async function inspectFields(page) {
  const controls = page.locator(
    "input:visible,select:visible,textarea:visible",
  );
  let checked = 0;
  for (let i = 0; i < (await controls.count()); i++) {
    const control = controls.nth(i);
    if (!(await control.isEnabled())) continue;
    await control.scrollIntoViewIfNeeded();
    await page.keyboard.press("Tab");
    await control.focus();
    const before = await control.evaluate((el) => ({
      top: el.getBoundingClientRect().top + scrollY,
      height: el.getBoundingClientRect().height,
    }));
    await control.hover();
    const state = await control.evaluate((el) => {
      const style = getComputedStyle(el),
        rect = el.getBoundingClientRect(),
        label = el.closest("label");
      let gap = null;
      if (
        label &&
        (label.classList.contains("field") || label.closest(".filters"))
      ) {
        const text = [...label.childNodes].find(
          (n) => n.nodeType === Node.TEXT_NODE && n.textContent.trim(),
        );
        if (text) {
          const range = document.createRange();
          range.selectNodeContents(text);
          gap = rect.top - range.getBoundingClientRect().bottom;
        }
      }
      return {
        name: el.getAttribute("aria-label") || el.name || el.id,
        outline: style.outlineStyle,
        width: parseFloat(style.outlineWidth),
        offset: parseFloat(style.outlineOffset),
        gap,
      };
    });
    assert.equal(state.outline, "solid", JSON.stringify(state));
    assert(state.width >= 2, JSON.stringify(state));
    assert(state.offset + state.width <= 0, JSON.stringify(state));
    if (state.gap !== null) assert(state.gap >= 5.5, JSON.stringify(state));
    const after = await control.evaluate((el) => ({
      top: el.getBoundingClientRect().top + scrollY,
      height: el.getBoundingClientRect().height,
    }));
    assert(Math.abs(before.top - after.top) < 0.5, "Hover moved field");
    assert(Math.abs(before.height - after.height) < 0.5, "Hover resized field");
    checked++;
  }
  await page.addScriptTag({ content: axeSource });
  const violations = await page.evaluate(async () =>
    (
      await window.axe.run(document, {
        runOnly: {
          type: "tag",
          values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
        },
      })
    ).violations.map((v) => ({
      id: v.id,
      targets: v.nodes.map((n) => n.target),
    })),
  );
  assert.deepEqual(violations, []);
  assert(
    await page.evaluate(
      () => document.documentElement.scrollWidth <= innerWidth,
    ),
  );
  return checked;
}
(async () => {
  const browser = await chromium.launch({
      headless: true,
      ...(process.env.LIVO_CHROME_PATH
        ? { executablePath: process.env.LIVO_CHROME_PATH }
        : {}),
    }),
    context = await browser.newContext();
  const template = JSON.parse(
    fs.readFileSync(
      path.join(__dirname, "fixtures/booking-live-row.json"),
      "utf8",
    ),
  );
  const rows = Array.from({ length: 32 }, (_, i) => ({
    ...template,
    id: "11111111-1111-4111-8111-" + String(i + 1).padStart(12, "0"),
    status: i === 31 ? "cancelled" : "pending",
  }));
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
    ".test-signature";
  await context.addInitScript(
    ({ user, token }) =>
      localStorage.setItem(
        "livo-admin-auth",
        JSON.stringify({
          access_token: token,
          refresh_token: "test-refresh",
          expires_at: Math.floor(Date.now() / 1000) + 3600,
          expires_in: 3600,
          token_type: "bearer",
          user,
        }),
      ),
    { user, token },
  );
  await context.route("https://dlzmkkmnmrbvxoazzbpi.supabase.co/**", (r) => {
    assert.equal(r.request().method(), "GET");
    const u = new URL(r.request().url());
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(
        u.pathname === "/auth/v1/user"
          ? user
          : u.pathname === "/rest/v1/bookings"
            ? rows
            : [],
      ),
    });
  });
  const page = await context.newPage(),
    errors = [],
    results = [];
  page.on("pageerror", (e) => errors.push(e.message));
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    for (const route of [
      "/admin",
      "/admin/bookings?tab=past",
      "/admin/bookings/new",
      "/admin/bookings/detail?id=" + rows[0].id,
      "/admin/customers",
      "/admin/customers/detail?phone=%2B16045550101",
    ]) {
      await page.goto(base + route);
      await page.locator("#content:not([hidden])").waitFor();
      if (route === "/admin/bookings/new")
        await page
          .getByLabel("Service", { exact: true })
          .selectOption({ index: 1 });
      results.push({ width, route, fields: await inspectFields(page) });
    }
    await page.goto(base + "/admin/bookings?tab=past");
    await page.locator("#content:not([hidden])").waitFor();
    assert.equal(
      await page.locator("#payment option[value=unknown]").count(),
      1,
    );
    await page.getByLabel("Payment", { exact: true }).selectOption("unknown");
    assert.equal(await page.locator("#results article").count(), 31);
    await page.getByLabel("Date from", { exact: true }).fill("2027-01-01");
    await page.getByLabel("Date from", { exact: true }).dispatchEvent("change");
    await page
      .getByLabel("Service", { exact: true })
      .selectOption({ index: 1 });
    await page.getByLabel("Payment", { exact: true }).selectOption("paid");
    await page
      .getByText("No jobs match these filters", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    for (const id of ["from", "to", "service", "payment"])
      assert.equal(await page.locator("#" + id).inputValue(), "");
    assert.equal(await page.locator("#results article").count(), 31);
    assert.equal(
      await page
        .getByRole("button", { name: "Past", exact: true })
        .getAttribute("aria-pressed"),
      "true",
    );
    assert.equal(
      await page
        .getByText("No jobs match these filters", { exact: true })
        .count(),
      0,
    );
    await page.goto(base + "/admin/bookings?unpaid=1");
    await page
      .getByText("No jobs match these filters", { exact: true })
      .waitFor();
    await page
      .getByRole("button", { name: "Clear filters", exact: true })
      .click();
    assert.equal(await page.locator("#results article").count(), 32);
    assert(!new URL(page.url()).searchParams.has("unpaid"));
  }
  const signedOut = await browser.newContext(),
    login = await signedOut.newPage();
  for (const width of [390, 1280]) {
    await login.setViewportSize({ width, height: 844 });
    await login.goto(base + "/admin/login");
    await login.locator("#login-form").waitFor();
    results.push({
      width,
      route: "/admin/login",
      fields: await inspectFields(login),
    });
  }
  assert.deepEqual(errors, []);
  console.log(JSON.stringify(results));
  console.log(
    "PASS: inset focus/hover and clear label spacing on every admin form; Unknown/NULL payment and Clear filters verified on phone and desktop",
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
