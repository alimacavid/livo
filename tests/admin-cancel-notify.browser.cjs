// Every Supabase request is intercepted; no real cancellation or notice is sent.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE ||
    "../validation/browser-runtime/node_modules/playwright",
);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4329";
const template = JSON.parse(
  fs.readFileSync("tests/fixtures/booking-live-row.json", "utf8"),
);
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
(async () => {
  const browser = await chromium.launch({
    headless: true,
    ...(process.env.LIVO_CHROME_PATH
      ? { executablePath: process.env.LIVO_CHROME_PATH }
      : {}),
  });
  for (const width of [390, 1280]) {
    const context = await browser.newContext({
      viewport: { width, height: 844 },
    });
    await context.addInitScript(
      ({ user, token }) =>
        localStorage.setItem(
          "livo-admin-auth",
          JSON.stringify({
            access_token: token,
            refresh_token: "test",
            expires_at: Math.floor(Date.now() / 1000) + 3600,
            token_type: "bearer",
            user,
          }),
        ),
      { user, token },
    );
    const id = (n) => "11111111-1111-4111-8111-" + String(n).padStart(12, "0");
    let rows = Array.from({ length: 6 }, (_, i) => ({
        ...template,
        id: id(i + 1),
        status: "pending",
      })),
      notices = 0,
      patches = 0,
      mode = "sent";
    await context.route("https://dlzmkkmnmrbvxoazzbpi.supabase.co/**", (r) => {
      const u = new URL(r.request().url()),
        method = r.request().method();
      let body = [],
        status = 200;
      if (u.pathname === "/auth/v1/user") body = user;
      else if (u.pathname === "/rest/v1/bookings") {
        if (method === "GET") body = rows;
        else if (method === "PATCH") {
          patches++;
          const row = rows.find(
            (b) => "eq." + b.id === u.searchParams.get("id"),
          );
          Object.assign(row, r.request().postDataJSON());
          body = { id: row.id };
        } else throw Error("Unexpected " + method);
      } else if (u.pathname === "/functions/v1/admin-cancel-notify") {
        assert.equal(method, "POST");
        assert.equal(r.request().headers().authorization, "Bearer " + token);
        const input = r.request().postDataJSON();
        assert.deepEqual(Object.keys(input), ["booking_id"]);
        assert.equal(
          rows.find((b) => b.id === input.booking_id).status,
          "cancelled",
        );
        notices++;
        if (mode === "unavailable") {
          status = 404;
          body = { error: "Function not found" };
        } else if (mode === "partial")
          body = { sms: { status: "failed" }, email: { status: "sent" } };
        else if (mode === "skip")
          body = { sms: { status: "skipped" }, email: { status: "skipped" } };
        else if (mode === "log")
          body = {
            sms: { status: "sent" },
            email: { status: "sent" },
            log_error: true,
          };
        else body = { sms: { status: "sent" }, email: { status: "sent" } };
      } else assert.equal(method, "GET");
      return r.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    const page = await context.newPage(),
      errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    async function open(path) {
      await page.goto(base + path);
      await page.locator("#content:not([hidden])").waitFor();
    }
    async function confirm(notify = true) {
      const dialog = page.getByRole("dialog");
      const checkbox = dialog.getByRole("checkbox", {
        name: "Text + email the customer",
        exact: true,
      });
      assert(await checkbox.isChecked());
      await checkbox.setChecked(notify);
      await dialog
        .getByRole("button", { name: "Yes, cancel", exact: true })
        .click();
    }
    async function result(text) {
      await page.getByText(text, { exact: true }).waitFor();
      assert.equal(
        rows.filter((b) => b.status === "cancelled").length,
        patches,
      );
    }
    await open("/admin/bookings?tab=past");
    await page.locator('[data-booking-id="' + id(1) + '"] summary').click();
    await page.locator('[data-cancel-booking="' + id(1) + '"]').click();
    assert(
      await page
        .getByRole("checkbox", { name: "Text + email the customer" })
        .isChecked(),
    );
    await page
      .getByRole("button", { name: "Keep booking", exact: true })
      .click();
    assert.equal(patches, 0);
    assert.equal(notices, 0);
    await page.locator('[data-cancel-booking="' + id(1) + '"]').click();
    await confirm();
    await result("Cancelled · text sent · email sent");
    assert.equal(notices, 1);
    await open("/admin/bookings/detail?id=" + id(2));
    await page.locator("#booking-form [name=admin_service_id]").selectOption("house-cleaning/regular-cleaning");
    await page.locator("#booking-form [name=visit_date]").fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
    await page.getByLabel("Status", { exact: true }).selectOption("cancelled");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await confirm(false);
    await result("Cancelled · customer not notified");
    assert.equal(notices, 1);
    mode = "partial";
    await open("/admin/bookings/detail?id=" + id(3));
    if (!await page.locator('.cancel-row details').evaluate(el => el.open)) await page.locator('.cancel-row summary').click();
    await page
      .getByRole("button", { name: "Cancel booking", exact: true })
      .click();
    await confirm();
    await result("Cancelled · text failed · email sent");
    assert.equal(notices, 2);
    mode = "unavailable";
    await open("/admin/bookings/detail?id=" + id(4));
    if (!await page.locator('.cancel-row details').evaluate(el => el.open)) await page.locator('.cancel-row summary').click();
    await page
      .getByRole("button", { name: "Cancel booking", exact: true })
      .click();
    await confirm();
    await result(
      "Cancelled · text failed · email failed (notification service unavailable)",
    );
    assert.equal(rows.find((b) => b.id === id(4)).status, "cancelled");
    assert.equal(notices, 3);
    mode = "skip";
    await open("/admin/bookings/detail?id=" + id(5));
    if (!await page.locator('.cancel-row details').evaluate(el => el.open)) await page.locator('.cancel-row summary').click();
    await page
      .getByRole("button", { name: "Cancel booking", exact: true })
      .click();
    await confirm();
    await result(
      "Cancelled · text skipped (no phone) · email skipped (no email)",
    );
    mode = "log";
    await open("/admin/bookings/detail?id=" + id(6));
    await page.locator("#booking-form [name=admin_service_id]").selectOption("house-cleaning/regular-cleaning");
    await page.locator("#booking-form [name=visit_date]").fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
    await page.getByLabel("Status", { exact: true }).selectOption("cancelled");
    await page
      .getByRole("button", { name: "Save changes", exact: true })
      .click();
    await confirm();
    await result(
      "Cancelled · text sent · email sent · notification log failed",
    );
    await page.locator(".cancel-row summary").click();
    await page.locator("[data-delete-booking]").click();
    assert.equal(
      await page.getByRole("dialog").getByRole("checkbox").count(),
      0,
    );
    await page.keyboard.press("Escape");
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      "PASS",
      width,
      "all cancel paths: default-on, opt-out, keep booking, status gate/JWT, success/partial/skip/unavailable/log-error results, no deletion notice",
    );
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
