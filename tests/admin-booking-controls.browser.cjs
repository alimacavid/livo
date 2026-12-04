// All Supabase requests are mocked, including mutations. No live rows are changed.
const fs = require("node:fs"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE ||
    "../validation/browser-runtime/node_modules/playwright",
);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4329";
const axe = fs.readFileSync(
  process.env.LIVO_AXE_PATH || "../audit-axe.min.js",
  "utf8",
);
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
    let rows = [1, 2, 3, 4].map((n) => ({
      ...template,
      id: id(n),
      visit_date: "2026-11-29",
      status: n === 2 || n === 3 ? "cancelled" : "pending",
      address: n === 4 ? "123 Main, Burnaby" : null,
      items: [{ svcName: "House Cleaning", price: n === 4 ? 230 : 40 }],
      total: n === 4 ? 161 : 0,
      first_time_discount: true,
    }));
    let deletes = 0,
      patches = 0,
      deny = true;
    await context.route("https://dlzmkkmnmrbvxoazzbpi.supabase.co/**", (r) => {
      const u = new URL(r.request().url()),
        method = r.request().method();
      let body = [],
        status = 200;
      if (u.pathname === "/functions/v1/admin-cancel-notify")
        body = { sms: { status: "sent" }, email: { status: "sent" } };
      else if (u.pathname === "/auth/v1/user") body = user;
      else if (u.pathname === "/rest/v1/bookings") {
        if (method === "GET") body = rows;
        else if (method === "PATCH") {
          patches++;
          const record = rows.find(
            (b) => "eq." + b.id === u.searchParams.get("id"),
          );
          Object.assign(record, r.request().postDataJSON());
          body = { id: record.id };
        } else if (method === "DELETE") {
          deletes++;
          assert.equal(u.searchParams.get("status"), "eq.cancelled");
          const record = rows.find(
            (b) => "eq." + b.id === u.searchParams.get("id"),
          );
          assert.equal(record.status, "cancelled");
          if (deny) {
            status = 403;
            body = { code: "42501", message: "permission denied" };
          } else {
            rows = rows.filter((b) => b.id !== record.id);
            body = { id: record.id };
          }
        } else throw Error("Unexpected " + method);
      } else assert.equal(method, "GET");
      return r.fulfill({
        status,
        contentType: "application/json",
        body: JSON.stringify(body),
      });
    });
    const page = await context.newPage();
    page.on("dialog", () => {
      throw Error("Native prompt must not be used");
    });
    const errors = [];
    page.on("pageerror", (e) => errors.push(e.message));
    async function open(path) {
      await page.goto(base + path);
      await page.locator("#content:not([hidden])").waitFor();
    }
    async function auditDialog() {
      await page.addScriptTag({ content: axe });
      assert.deepEqual(
        await page.evaluate(async () =>
          (
            await window.axe.run(document, {
              runOnly: {
                type: "tag",
                values: [
                  "wcag2a",
                  "wcag2aa",
                  "wcag21a",
                  "wcag21aa",
                  "wcag22aa",
                ],
              },
            })
          ).violations.map((v) => ({
            id: v.id,
            targets: v.nodes.map((n) => n.target),
          })),
        ),
        [],
      );
      assert(
        await page.evaluate(
          () => document.documentElement.scrollWidth <= innerWidth,
        ),
      );
    }
    await open("/admin/bookings?tab=past");
    assert.equal(await page.locator(".late-tag").count(), 0);
    assert.equal(await page.locator("[data-delete-booking]").count(), 0);
    assert(await page.getByText("No address", { exact: true }).count());
    assert.equal(
      await page.getByText("Check city", { exact: true }).count(),
      0,
    );
    await page.locator('[data-booking-id="' + id(1) + '"] summary').click();
    await page.locator('[data-cancel-booking="' + id(1) + '"]').click();
    await auditDialog();
    await page
      .getByRole("heading", { name: "Cancel this booking?", exact: true })
      .waitFor();
    assert.equal(
      await page.locator("#confirm-booking").innerText(),
      "Example Customer · House Cleaning · 2026-11-29",
    );
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Keep booking" })
      .click();
    assert.equal(patches, 0);
    await page.locator('[data-cancel-booking="' + id(1) + '"]').click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Yes, cancel", exact: true })
      .click();
    await page
      .getByText("Cancelled · text sent · email sent", { exact: true })
      .waitFor();
    assert.equal(patches, 1);
    await open("/admin/bookings/detail?id=" + id(4));
    await page
      .getByText("First-time discount (30%)", { exact: true })
      .waitFor();
    assert.equal(await page.locator(".price-difference").count(), 0);
    assert((await page.locator("#content").innerText()).includes("-$69"));
    await page.locator("#booking-form [name=admin_service_id]").selectOption("house-cleaning/regular-cleaning");
    await page.locator("#booking-form [name=visit_date]").fill(new Date(Date.now()+86400000).toISOString().slice(0,10));
    await page.getByLabel("Status", { exact: true }).selectOption("cancelled");
    await page.getByRole("button", { name: "Save changes" }).click();
    await page.getByRole("dialog").waitFor();
    await page.keyboard.press("Escape");
    assert.equal(patches, 1);
    await page.getByLabel("Status", { exact: true }).selectOption("pending");
    await page
      .getByRole("button", { name: "Cancel booking", exact: true })
      .click();
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Yes, cancel", exact: true })
      .click();
    await page.locator("[data-delete-booking]").waitFor();
    assert.equal(patches, 2);
    await open("/admin/bookings?tab=cancelled");
    await page.locator('[data-booking-id="' + id(2) + '"] summary').click();
    await page.locator('[data-delete-booking="' + id(2) + '"]').click();
    const dialog = page.getByRole("dialog"),
      confirm = dialog.getByRole("button", {
        name: "Delete permanently",
        exact: true,
      });
    assert(await confirm.isDisabled());
    await dialog.getByLabel("Type DELETE to confirm").fill("delete");
    assert(await confirm.isDisabled());
    assert.equal(deletes, 0);
    await auditDialog();
    await dialog.getByLabel("Type DELETE to confirm").fill("DELETE");
    await confirm.click();
    await page.getByText(/Booking was not deleted/).waitFor();
    assert.equal(deletes, 1);
    assert.equal(
      await page.locator('[data-booking-id="' + id(2) + '"]').count(),
      1,
    );
    deny = false;
    await page.locator('[data-delete-booking="' + id(2) + '"]').click();
    await page
      .getByRole("dialog")
      .getByLabel("Type DELETE to confirm")
      .fill("DELETE");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete permanently", exact: true })
      .click();
    await page
      .getByText("Booking permanently deleted.", { exact: true })
      .waitFor();
    assert.equal(
      await page.locator('[data-booking-id="' + id(2) + '"]').count(),
      0,
    );
    await open("/admin/bookings/detail?id=" + id(3));
    assert(
      (await page.locator(".price-difference").innerText()).includes("-$40"),
    );
    await page.locator("[data-delete-booking]").click();
    await page
      .getByRole("dialog")
      .getByLabel("Type DELETE to confirm")
      .fill("DELETE");
    await page
      .getByRole("dialog")
      .getByRole("button", { name: "Delete permanently", exact: true })
      .click();
    await page.waitForURL(/\/admin\/bookings\/?\?tab=cancelled/);
    await page.locator("#content:not([hidden])").waitFor();
    assert(!rows.some((b) => b.id === id(3)));
    assert.deepEqual(errors, []);
    await context.close();
    console.log(
      "PASS",
      width,
      "in-page cancel/delete, typed guard, denied-delete recovery, detail redirect, historical discount, no address, no old late tags and dialog accessibility",
    );
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
