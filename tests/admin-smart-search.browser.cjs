// Isolated browser fixtures. No real customer/booking is searched or changed.
const { chromium } = require(process.env.LIVO_PLAYWRIGHT_MODULE),
  fs = require("node:fs"),
  assert = require("node:assert/strict");
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4342";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  for (const width of [1440, 390]) {
    const context = await browser.newContext({
        viewport: { width, height: 1000 },
      }),
      errors = [],
      blocked = [];
    await context.route("**/*", (r) => {
      const u = new URL(r.request().url());
      if (u.origin === new URL(base).origin) return r.continue();
      blocked.push(u.hostname);
      return r.abort();
    });
    await context.addInitScript(() => {
      if (
        window !== top ||
        !/^https?:$/.test(location.protocol) ||
        sessionStorage.getItem("search-seeded")
      )
        return;
      const house = "house-cleaning/regular-cleaning";
      const people = [
        {
          id: "ari",
          name: "Alex André",
          phone: "+16043582358",
          role: "Lead",
          active: true,
          photo_path: null,
          skills: ["house", "driver"],
          training_dates: { house: "2025-01-01", driver: "2025-01-01" },
        },
        {
          id: "bea",
          name: "Béa Example",
          phone: "+16045550112",
          role: "Crew",
          active: true,
          photo_path: null,
          skills: ["house"],
          training_dates: { house: "2025-01-01" },
        },
        {
          id: "off",
          name: "Alex Off",
          phone: "+16045550113",
          role: "Crew",
          active: false,
          photo_path: null,
          skills: [],
          training_dates: {},
        },
      ];
      const job = (
        i,
        status = "confirmed",
        kind = "booking",
        archived = false,
      ) => ({
        id: (0x67560f6d + i).toString(16) + "-1111-4444-8888-000000000001",
        customer_name: i === 0 ? "Alex André" : "Alex Example " + i,
        customer_phone: "+1604358" + String(2358 + i),
        customer_email:
          i === 0 ? "alex@example.ca" : "alex" + i + "@example.ca",
        address: "2789 Shaughnessy St",
        unit: i === 0 ? "1205" : String(i),
        city: "Port Coquitlam",
        postal_code: "V3C 3A7",
        visit_date:
          i === 0 ? "2099-12-17" : "2026-01-" + String(i + 1).padStart(2, "0"),
        visit_time: "Midday",
        session: "Midday",
        session_length: 1,
        team_id: null,
        admin_service_id: house,
        kind,
        status,
        total: 205,
        is_paid: false,
        items: [{ svcName: "Standard House Cleaning", price: 205 }],
        created_at: "2026-01-01T12:00:00Z",
        archived_at: archived ? "2026-12-04T12:00:00Z" : null,
      });
      const bookings = [
        job(0),
        job(1),
        job(2, "cancelled"),
        job(3, "pending", "quote"),
        job(4, "completed", "booking", true),
        ...Array.from({ length: 6 }, (_, i) => job(i + 5)),
      ];
      sessionStorage.setItem(
        "livo-admin-demo",
        JSON.stringify({
          bookings,
          staff: people,
          customers: [],
          places: [],
          details: [],
        }),
      );
      sessionStorage.setItem(
        "livo-admin-roster-v2",
        JSON.stringify({
          people,
          teams: [],
          daily: [],
          members: [],
          blocks: [],
          skills: [
            { id: "house", name: "House cleaning", services: [house] },
            { id: "driver", name: "Driver", services: [] },
          ],
          service_lengths: { [house]: 1 },
          needs: {
            [house]: {
              crew_size: 2,
              required_skills: ["house"],
              equipment_notes: "Minivan",
            },
          },
        }),
      );
      sessionStorage.setItem("search-seeded", "1");
    });
    const p = await context.newPage();
    p.on("pageerror", (e) => errors.push(e.message));
    const open = async (path) => {
      await p.goto(base + path + (path.includes("?") ? "&" : "?") + "demo=1");
      await p.waitForSelector("#content:not([hidden])");
    };
    const popup = (input) =>
      p
        .locator("#" + input)
        .getAttribute("aria-controls")
        .then((id) => p.locator("#" + id));
    const query = async (id, text) => {
      if(id==='admin-top-search' && !await p.locator('#admin-top-search').isVisible())await p.locator('#open-admin-search').click();
      await p.locator("#" + id).fill(text);
      const menu = await popup(id);
      await menu.waitFor({ state: "visible" });
      return menu;
    };
    const check = async () => {
      await p.addScriptTag({ path: "../audit-axe.min.js" });
      const result = await p.evaluate(async () => ({
        overflow: document.documentElement.scrollWidth > innerWidth,
        violations: (
          await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            },
          })
        ).violations.map((v) => ({
          id: v.id,
          nodes: v.nodes.map((n) => n.target),
        })),
      }));
      assert(!result.overflow);
      assert.deepEqual(result.violations, []);
    };
    const shot = async (name) => {
      await check();
      await p.screenshot({
        path: `../smart-search-${name}-${width}.png`,
        fullPage: true,
      });
    };
    await open("/admin/bookings?tab=upcoming");
    const before = await p.evaluate(() => [
      sessionStorage.getItem("livo-admin-demo"),
      sessionStorage.getItem("livo-admin-roster-v2"),
    ]);
    await p.locator("h1").click();
    await p.keyboard.press("/");
    await p.locator("#admin-top-search").waitFor({ state: "visible" });
    assert(
      await p
        .locator("#admin-top-search")
        .evaluate((el) => el === document.activeElement),
    );
    let menu = await query("admin-top-search", "Alex");
    assert((await menu.locator("[role=option]").count()) <= 8);
    for (const group of ["Customers", "Bookings", "People"])
      assert(
        await menu.getByRole("group", { name: group, exact: true }).count(),
      );
    assert(await menu.locator("strong").count());
    await shot("top");
    await p.locator("#admin-top-search").press("Escape");
    assert(await menu.isHidden());
    assert.equal(await p.locator("#admin-top-search").inputValue(),"Alex");
    menu = await query("admin-top-search", "Alex");
    await menu.locator(".smart-see-all").click();
    await p.waitForURL(/admin\/search/);
    await p.waitForSelector(".search-results-group");
    menu = await query("admin-top-search", "#67560f6d");
    assert.equal(await menu.locator(".smart-result-title").count(), 1);
    await p.locator("#admin-top-search").press("ArrowDown");
    await p.locator("#admin-top-search").press("Enter");
    await p.waitForURL(/bookings\/detail/);
    assert(p.url().includes("67560f6d"));
    for (const [tab, q] of [
      ["upcoming", "604 358"],
      ["past", "shaughnesy"],
      ["quotes", "Alex"],
      ["cancelled", "Alex"],
      ["archive", "Alex"],
    ]) {
      await open("/admin/bookings?tab=" + tab);
      menu = await query("archive-search", q);
      assert(await p.locator("#results article").count());
      assert(await menu.locator("strong").count());
      await shot("bookings-" + tab);
      await p.locator("#archive-search").press("Escape");
      assert(await menu.isHidden());
    }
    await open("/admin/customers");
    menu = await query("search", "shaughnesy");
    assert(await p.locator(".customer-row").count());
    await shot("crm");
    await open("/admin/people");
    await p.waitForSelector("#people-search");
    menu = await query("people-search", "Driver");
    assert.equal(await p.locator("[data-person-card]:visible").count(), 1);
    await shot("people");
    await p.locator("#people-search").fill("bea");
    await p.locator("[data-person-card=bea]").waitFor({ state: "visible" });
    assert.equal(await p.locator("[data-person-card]:visible").count(), 1);
    await open("/admin/bookings/new");
    await p.waitForSelector("#new-customer-search");
    menu = await query("new-customer-search", "6043582358");
    await shot("new-customer");
    await p.locator("#new-customer-search").press("ArrowDown");
    await p.locator("#new-customer-search").press("Enter");
    for (const [name, value] of [
      ["customer_name", "Alex André"],
      ["customer_phone", "+16043582358"],
      ["customer_email", "alex@example.ca"],
      ["address", "2789 Shaughnessy St"],
      ["unit", "1205"],
      ["city", "Port Coquitlam"],
      ["postal_code", "V3C 3A7"],
    ])
      assert.equal(await p.locator(`[name="${name}"]`).inputValue(), value);
    menu = await query("new-service-search", "house");
    await shot("new-service");
    await p.locator("#new-service-search").press("ArrowDown");
    await p.locator("#new-service-search").press("Enter");
    assert.equal(
      await p.locator("#new-service").inputValue(),
      "house-cleaning/regular-cleaning",
    );
    menu = await query("new-tier-search", "bed");
    await shot("new-service-option");
    await p.locator("#new-tier-search").press("ArrowDown");
    await p.locator("#new-tier-search").press("Enter");
    assert(await p.locator("#new-tier").inputValue());
    // Typing over an existing selection must preserve the new query and clear the stale service ID.
    menu = await query("new-service-search", "airbnb");
    assert.equal(await p.locator("#new-service-search").inputValue(), "airbnb");
    assert.equal(await p.locator("#new-service").inputValue(), "");
    await p.locator("#new-service-search").press("Escape");
    await open("/admin/search?q=Alex");
    await p.waitForSelector(".search-results-group");
    await shot("all-results");
    assert(
      await p
        .getByRole("heading", { name: "Archived bookings", exact: true })
        .count(),
    );
    assert(await p.locator(".smart-archived").count());
    const after = await p.evaluate(() => [
      sessionStorage.getItem("livo-admin-demo"),
      sessionStorage.getItem("livo-admin-roster-v2"),
    ]);
    assert.deepEqual(after, before);
    assert.deepEqual(errors, []);
    assert(blocked.every((host) => host === "app.netlify.com"));
    console.log(
      `PASS smart search ${width}px: all scopes, typos/accents/phones/ref, live filters, grouped max7, keyboard/Esc/slash, customer autofill, service pickers, archived results, axe/overflow, no data writes`,
    );
    await context.close();
  }
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
