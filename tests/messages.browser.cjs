// Example data only. Every external request is blocked; no SMS/DB writes occur.
const assert = require("node:assert/strict"), fs = require("node:fs");
const { chromium } = require(
  process.env.LIVO_PLAYWRIGHT_MODULE || "playwright",
);
const base = process.env.ADMIN_BASE || "http://127.0.0.1:4342",
  out = process.env.LIVO_ARTIFACT_DIR || "../messages-screenshots";
fs.mkdirSync(out, { recursive: true });
const id = (n) => "00000000-0000-4000-8000-" + String(n).padStart(12, "0"),
  date = "2026-12-17";
const people = [{
  id: id(1),
  name: "Sam Lead",
  phone: "+16045550101",
  role: "Lead",
  active: true,
  photo_path: null,
  skills: ["house"],
}, {
  id: id(2),
  name: "Ati Crew",
  phone: "6045550102",
  role: "Crew",
  active: true,
  photo_path: null,
  skills: ["house"],
}, {
  id: id(3),
  name: "No Phone",
  phone: "",
  role: "Crew",
  active: true,
  photo_path: null,
  skills: ["house"],
}];
const job = {
  id: id(10),
  created_at: "2026-12-04T20:00Z",
  customer_name: "Alex Shaughnessy",
  customer_phone: "+16045550199",
  customer_email: "alex@example.com",
  customer_id: id(30),
  address: "2789 Shaughnessy St",
  unit: "1205",
  city: "Port Coquitlam",
  visit_date: date,
  visit_time: "Midday",
  session: "Midday",
  session_length: 1,
  kind: "booking",
  status: "confirmed",
  total: 205,
  items: [{ svcName: "House cleaning", price: 205 }],
  division: "house-cleaning",
  admin_service_id: "house-cleaning/regular-cleaning",
  crew_lead_id: id(1),
  team_id: id(20),
  notes: "Bring supplies",
  access_notes: "Side door",
  is_paid: false,
};
const data = {
  bookings: [job],
  staff: people,
  customers: [{
    id: id(30),
    name: job.customer_name,
    phone: job.customer_phone,
    email: job.customer_email,
  }],
  places: [],
  details: [],
};
const roster = {
  people,
  teams: [{ id: id(20), name: "Team 1", vehicle: "Minivan" }],
  daily: [{
    date,
    team_id: id(20),
    name: "Team 1",
    vehicle: "Minivan",
    lead_id: id(1),
    lunch_start: "12:00",
  }],
  members: people.map((p) => ({ person_id: p.id, team_id: id(20), date })),
  blocks: [],
  skills: [{
    id: "house",
    name: "House cleaning",
    services: ["house-cleaning/regular-cleaning"],
  }],
  needs: {},
  service_lengths: {},
};
const messages = [{
  id: id(50),
  recipient_name: "Alex Shaughnessy",
  phone: job.customer_phone,
  type: "customer",
  body: "Your LIVO reminder. Shaughnessy St.",
  status: "failed",
  error: "Twilio 30003: unreachable destination",
  twilio_sid: "SMfixture",
  created_at: "2026-12-05T03:00:00Z",
  source: "admin",
}, {
  id: id(51),
  recipient_name: "Sam Lead",
  phone: people[0].phone,
  type: "crew",
  body: "LIVO job for the team.",
  status: "sent",
  error: null,
  twilio_sid: "SMfixture2",
  created_at: "2026-12-04T20:00:00Z",
  source: "twilio",
}];
(async () => {
  const browser = await chromium.launch({ channel: "chrome", headless: true });
  try {
    for (const width of [1440, 390]) {
      const context = await browser.newContext({
          viewport: { width, height: 900 },
        }),
        remote = [];
      await context.route("**/*", (r) => {
        if (new URL(r.request().url()).origin === new URL(base).origin) {
          return r.continue();
        }
        remote.push(r.request().url());
        return r.abort();
      });
      await context.addInitScript(({ data, roster, messages }) => {
        if (window.top !== window.self) return;
        sessionStorage.setItem("livo-admin-demo", JSON.stringify(data));
        sessionStorage.setItem("livo-admin-roster-v2", JSON.stringify(roster));
        sessionStorage.setItem(
          "livo-demo-text-messages",
          JSON.stringify(messages),
        );
      }, { data, roster, messages });
      await context.addInitScript(() => {
        document.addEventListener("DOMContentLoaded", () => {
          const style = document.createElement("style");
          style.textContent =
            "[data-netlify-deploy-id]{display:none!important}";
          document.head.append(style);
        });
      });
      const p = await context.newPage(), errors = [];
      p.on("pageerror", (e) => errors.push(e.message));
      p.on("dialog", () => {
        throw Error("Native popup is forbidden");
      });
      await p.clock.setFixedTime(new Date("2026-12-05T04:00:00Z"));
      const check = async (label) => {
        await p.waitForTimeout(150);
        await p.addStyleTag({
          content: "[data-netlify-deploy-id]{display:none!important}",
        });
        await p.addScriptTag({
          path: process.env.LIVO_AXE_PATH || "../audit-axe.min.js",
        });
        const result = await p.evaluate(async () => ({
          overflow: document.documentElement.scrollWidth > innerWidth,
          violations: (await axe.run(document, {
            runOnly: {
              type: "tag",
              values: ["wcag2a", "wcag2aa", "wcag21aa", "wcag22aa"],
            },
          })).violations.map((v) => ({
            id: v.id,
            targets: v.nodes.map((n) => n.target),
          })),
        }));
        assert.equal(result.overflow, false, label + " overflow");
        assert.deepEqual(result.violations, [], label + " axe");
      };
      await p.goto(base + "/admin/messages?demo=1");
      await p.getByText("2 texts", { exact: true }).waitFor();
      assert.equal(
        await p.locator(".message-row").first().locator("strong").innerText(),
        "Alex Shaughnessy",
      );
      await check("Messages");
      await p.screenshot({
        path: out + "/messages-" + width + ".png",
        fullPage: true,
      });
      await p.locator("[data-text-filter=failed]").click();
      assert.equal(await p.locator(".message-row").count(), 1);
      await p.locator(".message-row").click();
      await p.getByText("Twilio 30003: unreachable destination", {
        exact: true,
      }).waitFor();
      await check("Text detail");
      await p.keyboard.press("Escape");
      await p.locator("[data-text-filter=all]").click();
      await p.locator("#message-search").fill("shaughnesy");
      await p.waitForTimeout(400);
      assert.equal(await p.locator(".message-row").count(), 1);
      await p.locator("#message-search").fill("");
      await p.waitForTimeout(350);
      assert.equal(
        await p.evaluate(() => {
          document.getElementById("new-text").click();
          const event = new Event("submit", {
            bubbles: true,
            cancelable: true,
          });
          document.querySelector("#text-compose").dispatchEvent(event);
          return event.defaultPrevented;
        }),
        true,
        "Preview must prevent native form navigation even before contacts finish loading",
      );
      const composer = p.locator(".messages-dialog");
      const recipientSearch = composer.getByLabel(
        "Find a customer or crew member",
        { exact: true },
      );
      await recipientSearch.fill("Sam");
      await composer.locator("[role=option]").filter({ hasText: "Sam Lead" })
        .first().click();
      assert.equal(
        await composer.getByLabel("Recipient type", { exact: true })
          .inputValue(),
        "crew",
      );
      await recipientSearch.fill("Alex");
      await composer.locator("[role=option]").filter({
        hasText: "Alex Shaughnessy",
      }).first().click();
      assert.equal(
        await composer.getByLabel("Phone", { exact: true }).inputValue(),
        job.customer_phone,
      );
      await composer.getByLabel("Message", { exact: true }).fill(
        "Hi Alex, this is a fixture text only.",
      );
      assert(await composer.locator("[data-quiet]").isVisible());
      await check("Composer");
      await composer.getByRole("button", { name: "Preview text", exact: true })
        .click();
      await check("Preview");
      await composer.getByRole("button", { name: "Send", exact: true }).click();
      await p.locator(".livo-confirm").getByText(
        /between 9pm and 8am Vancouver/,
      ).waitFor();
      await check("Quiet hours confirm");
      await p.screenshot({
        path: out + "/text-confirm-" + width + ".png",
        fullPage: false,
      });
      await p.keyboard.press("Shift+Tab");
      assert.equal(
        await p.locator(".livo-confirm [value=accept]").evaluate((e) =>
          e === document.activeElement
        ),
        true,
      );
      await p.keyboard.press("Escape");
      assert(await composer.isVisible());
      await composer.getByRole("button", { name: "Send", exact: true }).click();
      await p.locator(".livo-confirm [value=accept]").click();
      await composer.getByText("Simulated only. 1 text sent", { exact: true })
        .waitFor();
      await composer.getByRole("button", { name: "Close message panel" })
        .click();
      await p.goto(base + "/admin/bookings/detail?demo=1&id=" + job.id);
      await p.locator("[data-booking-text-crew]").click();
      await p.getByRole("heading", { name: "Text crew", exact: true })
        .waitFor();
      assert(
        (await p.locator(".messages-dialog").innerText()).includes(
          "No Phone: no phone",
        ),
      );
      assert(
        (await p.locator(".message-recipients").innerText()).includes(
          "Ati Crew",
        ),
      );
      assert(
        (await p.locator(".messages-dialog textarea").inputValue()).includes(
          "#1205",
        ),
      );
      await check("Crew composer");
      await p.screenshot({
        path: out + "/text-crew-" + width + ".png",
        fullPage: false,
      });
      await p.evaluate(() =>
        sessionStorage.setItem("livo-demo-text-fail", "1")
      );
      const crewPanel = p.locator(".messages-dialog");
      await crewPanel.getByRole("button", { name: "Preview text", exact: true })
        .click();
      await crewPanel.getByRole("button", { name: "Send", exact: true })
        .click();
      await p.locator(".livo-confirm [value=accept]").click();
      await crewPanel.getByText("Simulated only. 1 text sent · 1 text failed", {
        exact: true,
      }).waitFor();
      await check("Mixed send results");
      await p.evaluate(() => sessionStorage.removeItem("livo-demo-text-fail"));
      await p.keyboard.press("Escape");
      await p.locator("[data-booking-text-customer]").click();
      await p.locator("[name=template]").selectOption("running_late");
      assert(
        (await p.locator(".messages-dialog textarea").inputValue()).includes(
          "running late",
        ),
      );
      await p.keyboard.press("Escape");
      await p.goto(base + "/admin/team-up?demo=1&date=" + date);
      await p.locator("[data-text-job]").first().click();
      await p.getByRole("heading", { name: "Text crew", exact: true })
        .waitFor();
      await p.keyboard.press("Escape");
      assert(await p.locator("[data-text-session=Midday]").count() > 0);
      await p.goto(base + "/admin/schedule?demo=1&date=" + date);
      await p.locator("[data-schedule-view=day]").click();
      await p.locator("[data-text-session=Midday]").first().click();
      await p.getByRole("heading", { name: "Text crew", exact: true })
        .waitFor();
      await p.keyboard.press("Escape");
      assert.deepEqual(errors, []);
      assert.equal(
        remote.filter((url) =>
          url.includes("supabase.co") || url.includes("twilio.com")
        ).length,
        0,
      );
      console.log(
        "PASS",
        width,
        "Messages search/filter/detail, modal contact picker, preview/quiet-hours/focus/Esc/confirm, simulated send, booking/templates/crew phones, Team-up/Schedule actions; axe, no overflow, no live writes",
      );
      await context.close();
    }
  } finally {
    await browser.close();
  }
})().catch((e) => {
  console.error(e);
  process.exit(1);
});
