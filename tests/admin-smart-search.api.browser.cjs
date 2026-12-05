// Real client Auth/REST path; every remote call intercepted, no live database access.
const fs = require("node:fs"),
  assert = require("node:assert/strict"),
  { chromium } = require(process.env.LIVO_PLAYWRIGHT_MODULE),
  base = process.env.ADMIN_BASE || "http://127.0.0.1:4342";
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true }),
    context = await browser.newContext({
      viewport: { width: 1440, height: 1000 },
    });
  const user = {
    id: "00000000-0000-4000-8000-000000000001",
    aud: "authenticated",
    role: "authenticated",
    email: "fixture@example.com",
    app_metadata: { role: "admin" },
    user_metadata: {},
  };
  const token =
    Buffer.from('{"alg":"HS256"}').toString("base64url") +
    "." +
    Buffer.from(
      JSON.stringify({
        sub: user.id,
        exp: Math.floor(Date.now() / 1000) + 3600,
        role: "authenticated",
        app_metadata: user.app_metadata,
      }),
    ).toString("base64url") +
    ".signature";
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
  const template = JSON.parse(
      fs.readFileSync("tests/fixtures/booking-live-row.json", "utf8"),
    ),
    reads = {},
    writes = [];
  await context.route("**/*", async (r) => {
    const u = new URL(r.request().url()),
      method = r.request().method();
    if (u.origin === new URL(base).origin) return r.continue();
    if (u.hostname !== "dlzmkkmnmrbvxoazzbpi.supabase.co") return r.abort();
    if (method !== "GET") {
      writes.push(method + " " + u.pathname);
      return r.abort();
    }
    let body = [];
    if (u.pathname === "/auth/v1/user") body = user;
    else if (u.pathname.startsWith("/rest/v1/")) {
      const table = u.pathname.split("/").at(-1);
      reads[table] = (reads[table] || 0) + 1;
      if (table === "bookings")
        body = [
          {
            ...template,
            id: "67560f6d-1111-4444-8888-000000000001",
            customer_name: "Alex André",
            address: "2789 Shaughnessy St",
            archived_at: "2026-12-04T12:00:00Z",
          },
        ];
      if (table === "people")
        body = [
          {
            id: "lead",
            name: "Béa Example",
            phone: "+16045550112",
            role: "Lead",
            active: true,
          },
        ];
      if (table === "person_skill_tags")
        body = [{ person_id: "lead", skill_id: "driver" }];
      if (table === "admin_skills") body = [{ id: "driver", name: "Driver" }];
    }
    return r.fulfill({
      status: 200,
      contentType: "application/json",
      body: JSON.stringify(body),
    });
  });
  const p = await context.newPage();
  await p.goto(base + "/admin/bookings/");
  await p.waitForSelector("#content:not([hidden])");
  const input = p.locator("#admin-top-search");
  await input.fill("a");
  await p.waitForTimeout(350);
  assert.equal(reads.people, undefined);
  await input.fill("dr");
  await p.waitForTimeout(120);
  assert.equal(reads.people, undefined);
  const menu = p.getByRole("listbox", { name: "All admin suggestions" });
  await menu.waitFor({ state: "visible" });
  assert.match(await menu.innerText(), /Béa Example/);
  await input.fill("shaughnesy");
  await p.waitForFunction(() =>
    document
      .querySelector(".smart-suggestions:not([hidden])")
      ?.textContent.includes("Shaughnessy"),
  );
  assert(await menu.locator(".smart-archived").count());
  await input.fill("Alex");
  await input.fill("bea");
  await p.waitForFunction(() =>
    document
      .querySelector(".smart-suggestions:not([hidden])")
      ?.textContent.includes("Béa Example"),
  );
  assert(!(await menu.innerText()).includes("Alex André"));
  assert.equal(reads.bookings, 1);
  for (const table of ["people", "person_skill_tags", "admin_skills"])
    assert.equal(reads[table], 1);
  assert.deepEqual(writes, []);
  console.log(
    "PASS real client: 2-character/250ms threshold, stale query suppression, archived hit, 3 cached admin-only people GETs, no repeated booking fetches, zero writes/functions",
  );
  await browser.close();
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
