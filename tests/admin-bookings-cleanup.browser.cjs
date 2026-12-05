const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { chromium } = require(process.env.LIVO_PLAYWRIGHT_MODULE);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4342";
const template = JSON.parse(
  fs.readFileSync("tests/fixtures/booking-live-row.json", "utf8"),
);
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
      viewport: { width, height: 1000 },
    });
    let external = 0;
    const errors = [];
    await context.route("**/*", (route) =>
      new URL(route.request().url()).origin === new URL(base).origin
        ? route.continue()
        : (external++, route.abort()),
    );
    const rows = [
      ["past-a", "Ali Example", "2026-01-01", "pending", "booking"],
      ["past-b", "At Example", "2026-02-01", "completed", "booking"],
      ["past-c", "Cancelled Example", "2026-03-01", "cancelled", "booking"],
      ["future", "Future Example", "2099-01-01", "pending", "booking"],
      ["future-c", "Future Cancelled", "2099-01-02", "cancelled", "booking"],
      ["quote", "Quote Example", "2099-02-01", "pending", "quote"],
    ].map(([id, customer_name, visit_date, status, kind]) => ({
      ...template,
      id,
      customer_name,
      visit_date,
      status,
      kind,
    }));
    await context.addInitScript((rows) => {
      if (window !== top || !/^https?:$/.test(location.protocol)) return;
      if (!sessionStorage.getItem("livo-admin-demo"))
        sessionStorage.setItem(
          "livo-admin-demo",
          JSON.stringify({
            bookings: rows,
            staff: [],
            customers: [],
            places: [],
            details: [],
          }),
        );
    }, rows);
    const page = await context.newPage();
    page.on("pageerror", (e) => errors.push(e.message));
    await page.goto(base + "/admin/bookings/?demo=1&tab=past");
    await page.waitForSelector("#archive-selected");
    assert.equal(await page.locator("#results .job").count(), 3);
    assert.equal(
      await page
        .locator("#results .job")
        .first()
        .getAttribute("data-booking-id"),
      "past-c",
    );
    await page
      .getByRole("button", { name: "Oldest first", exact: true })
      .click();
    assert.equal(
      await page
        .locator("#results .job")
        .first()
        .getAttribute("data-booking-id"),
      "past-a",
    );
    await page.getByRole("button", { name: "Cancelled", exact: true }).click();
    assert.equal(
      await page.locator('[data-sort="newest"]').getAttribute("aria-pressed"),
      "true",
    );
    await page.getByRole("button", { name: "Past", exact: true }).click();
    assert.equal(
      await page.locator('[data-sort="oldest"]').getAttribute("aria-pressed"),
      "true",
    );
    await page.reload();
    await page.waitForSelector("#archive-selected");
    assert.equal(
      await page.locator('[data-sort="oldest"]').getAttribute("aria-pressed"),
      "true",
    );
    await page.locator("#select-all-past").check();
    if (!await page.locator('#bulk-actions details').evaluate(el => el.open)) await page.locator('#bulk-actions summary').click();
    await page.locator('#remove-selected').click();
    assert.match(
      await page.locator("dialog").innerText(),
      /3 bookings selected/,
    );
    assert.match(
      await page.locator("dialog").innerText(),
      /Remove permanently\?/,
    );
    await page.locator("dialog input").fill("delete");
    assert(await page.locator('dialog [value="confirm"]').isDisabled());
    await page.locator('dialog [value="back"]').click();
    assert.equal(await page.locator("#results .job").count(), 3);
    await page.addScriptTag({ path: "../audit-axe.min.js" });
    let axe = await page.evaluate(
      async () =>
        (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations,
    );
    assert.deepEqual(
      axe.map((v) => ({ id: v.id, nodes: v.nodes.map((n) => n.target) })),
      [],
    );
    assert(
      await page.evaluate(
        () => document.documentElement.scrollWidth <= innerWidth,
      ),
    );
    await page.screenshot({
      path: `../admin-bookings-cleanup-${width}.png`,
      fullPage: true,
    });
    if (!await page.locator('#bulk-actions details').evaluate(el => el.open)) await page.locator('#bulk-actions summary').click();
    await page.locator('#remove-selected').click();
    await page.locator("dialog input").fill("DELETE");
    await page.screenshot({
      path: `../admin-bookings-remove-${width}.png`,
      fullPage: true,
    });
    await page.locator('dialog [value="confirm"]').click();
    await page.waitForFunction(() =>
      document
        .querySelector("#result-count")
        ?.textContent.startsWith("0 results"),
    );
    const saved = await page.evaluate(
      () => JSON.parse(sessionStorage.getItem("livo-admin-demo")).bookings,
    );
    assert.deepEqual(
      saved.map((b) => b.id),
      ["future", "future-c", "quote"],
    );
    await page.getByRole("button", { name: "Upcoming", exact: true }).click();
    assert.equal(await page.locator("[data-delete-booking]").count(), 0);
    await page.goto(base + "/admin/bookings/detail/?demo=1&id=future");
    await page.waitForSelector("#booking-form");
    assert.equal(await page.locator("[data-delete-booking]").count(), 0);
    // Reset isolated fixture to exercise past detail removal without cancelling first.
    await page.evaluate(
      (rows) =>
        sessionStorage.setItem(
          "livo-admin-demo",
          JSON.stringify({
            bookings: rows,
            staff: [],
            customers: [],
            places: [],
            details: [],
          }),
        ),
      rows,
    );
    await page.goto(base + "/admin/bookings/detail/?demo=1&id=past-a");
    await page.locator(".cancel-row summary").click();
    await page.locator('[data-delete-booking="past-a"]').click();
    await page.locator("dialog input").fill("DELETE");
    await page.locator('dialog [value="confirm"]').click();
    await page.waitForURL(/tab=past/);
    assert.equal(await page.locator('[data-booking-id="past-a"]').count(), 0);
    assert.deepEqual(errors, []);
    assert.equal(external, 0);
    console.log(
      `PASS ${width}px: all-status past, remembered tab sort, typed/cancelled bulk confirmation, bulk+detail removal, upcoming protected, zero notifications/network, axe/overflow`,
    );
    await context.close();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
