// Runs the actual non-demo Auth/REST loader against intercepted HTTP responses.
// All contacts are synthetic; no requests reach live Supabase and no writes run.
// See docs/admin-phase1.md for optional browser-runtime setup.
const fs = require("fs"),
  assert = require("node:assert/strict");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE ||
    "../validation/browser-runtime/node_modules/playwright",
);
(async () => {
  const browser = await chromium.launch({
      headless: true,
      ...(process.env.LIVO_CHROME_PATH
        ? { executablePath: process.env.LIVO_CHROME_PATH }
        : {}),
    }),
    context = await browser.newContext({ timezoneId: "Pacific/Auckland" });
  const baseRow = JSON.parse(
    fs.readFileSync(
      require("path").join(__dirname, "fixtures/booking-live-row.json"),
      "utf8",
    ),
  );
  const rows = Array.from({ length: 32 }, (_, i) => ({
    ...baseRow,
    id: "11111111-1111-4111-8111-" + String(i + 1).padStart(12, "0"),
    status: i === 31 ? "cancelled" : "pending",
    visit_date: i === 31 ? "2026-11-26" : "2026-11-29",
    ...(i >= 30
      ? {
          address: "100 Example, Coquitlam",
          division: "legacy-division",
          sub_service: "legacy-sub-service",
        }
      : {}),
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
  const responses = [],
    errors = [];
  await context.route(
    "https://dlzmkkmnmrbvxoazzbpi.supabase.co/**",
    async (route) => {
      const request = route.request(),
        url = new URL(request.url());
      assert.equal(
        request.method(),
        "GET",
        "Read-only regression must not mutate anything",
      );
      if (url.pathname === "/auth/v1/user")
        return route.fulfill({
          status: 200,
          contentType: "application/json",
          body: JSON.stringify(user),
        });
      assert(url.pathname.startsWith("/rest/v1/"));
      const table = url.pathname.split("/").pop();
      if (table === "bookings") {
        responses.push({
          path: url.pathname,
          query: url.search,
          rows: rows.length,
        });
        return route.fulfill({
          status: 200,
          headers: {
            "content-type": "application/json",
            "content-range": "0-31/32",
          },
          body: JSON.stringify(rows),
        });
      }
      return route.fulfill({
        status: 200,
        contentType: "application/json",
        body: "[]",
      });
    },
  );
  const page = await context.newPage();
  page.on("pageerror", (e) => errors.push(e.message));
  const base = process.env.ADMIN_BASE || "http://127.0.0.1:4328",
    results = [];
  for (const width of [390, 1280]) {
    await page.setViewportSize({ width, height: 844 });
    await page.goto(base + "/admin/bookings?tab=past");
    await page.locator("#content:not([hidden])").waitFor();
    assert(!new URL(page.url()).searchParams.has("demo"));
    assert.equal(await page.locator("#results article").count(), 31);
    assert.match(
      await page.locator("#result-count").textContent(),
      /31 results.*32 loaded/,
    );
    assert.equal(
      await page
        .locator("#results .payment-chip")
        .filter({ hasText: "Unknown" })
        .count(),
      31,
    );
    assert.equal(
      await page.getByText("Unknown area", { exact: true }).count(),
      30,
    );
    const pastIds = await page
      .locator("#results article")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.bookingId));
    await page.getByRole("button", { name: "Cancelled", exact: true }).click();
    assert.equal(await page.locator("#results article").count(), 1);
    const cancelledIds = await page
      .locator("#results article")
      .evaluateAll((nodes) => nodes.map((n) => n.dataset.bookingId));
    assert.equal(new Set([...pastIds, ...cancelledIds]).size, 32);
    // NULL is an explicit Unknown payment state, not a reason to reject a row.
    await page.getByLabel("Payment", { exact: true }).selectOption("unknown");
    assert.equal(await page.locator("#results article").count(), 1);
    await page.getByRole("button", { name: "Past", exact: true }).click();
    assert.equal(await page.locator("#results article").count(), 31);
    await page.getByLabel("Payment", { exact: true }).selectOption("");
    await page.locator("#results .job-title").first().click();
    await page.locator("#booking-form").waitFor();
    assert.equal(
      await page
        .getByLabel("Time / arrival window", { exact: true })
        .inputValue(),
      "Morning",
    );
    await page.goto(base + "/admin/bookings?tab=past");
    await page.locator("#content:not([hidden])").waitFor();
    await page.addScriptTag({
      content: fs.readFileSync(
        process.env.LIVO_AXE_PATH ||
          require.resolve(
            "../validation/browser-runtime/node_modules/axe-core/axe.min.js",
          ),
        "utf8",
      ),
    });
    const axe = await page.evaluate(async () =>
      (
        await window.axe.run(document, {
          runOnly: {
            type: "tag",
            values: ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"],
          },
        })
      ).violations.map((v) => ({
        id: v.id,
        nodes: v.nodes.map((n) => n.target),
      })),
    );
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth > innerWidth,
    );
    assert.deepEqual(axe, []);
    assert(!overflow);
    results.push({ width, past: 31, cancelled: 1, loaded: 32, axe, overflow });
  }
  {
    rows[0].items = [null, { svcName: { unexpected: true }, price: null }];
    rows[0].visit_time = "Unrecognized window";
    rows[1].items = { unexpected: "legacy JSON" };
    rows[2].scheduled_start_at = "not a timestamp";
    await page.goto(base + "/admin/bookings?tab=past");
    await page.locator("#content:not([hidden])").waitFor();
    assert.equal(await page.locator("#results article").count(), 31);
    assert(await page.getByText("Time needed", { exact: true }).count());
    assert(await page.getByText("Unknown service", { exact: true }).count());
    assert.deepEqual(errors, []);
    console.log(
      JSON.stringify({ results, bookingsRequests: responses.length }),
    );
  }
  assert(
    responses.length > 0,
    "Must use the real Auth/REST code path, not demo fixtures",
  );
  await browser.close();
  console.log(
    "PASS: live-mode Auth/REST 200 + full nullable row shape; Past 31 / Cancelled 1; all IDs accounted for; invalid metadata retained",
  );
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
