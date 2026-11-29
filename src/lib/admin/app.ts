import {
  db,
  demo,
  guard,
  load,
  updateBooking,
  saveDetails,
  adminHref,
} from "./data";
import {
  STATUS,
  TAGS,
  money,
  phone,
  city,
  travel,
  localParts,
  lateMinutes,
  timeKnown,
  timeOrder,
  dashboard,
  customerRows,
  history,
  isAdmin,
  type Booking,
  type Data,
} from "./model";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const content = $("content"),
  feedback = $("feedback");
const page = document.body.dataset.page!;
let data: Data;
let timer: ReturnType<typeof setInterval>;
// All customer/staff text is untrusted; escape it before HTML interpolation.
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const link = (path: string, label: string, cls = "") =>
  `<a class="${cls}" href="${esc(adminHref(path))}">${label}</a>`;
const detailPath = (b: Booking) =>
  `/admin/bookings/detail?id=${encodeURIComponent(b.id)}`;
const customerPath = (p: string) =>
  `/admin/customers/detail?phone=${encodeURIComponent(phone(p))}`;
function chip(b: Booking) {
  return `<span class="chip ${b.status === "completed" ? "green" : b.status === "cancelled" ? "gray" : ""}">${esc(STATUS[b.status as keyof typeof STATUS] || b.status)}</span>`;
}
function service(b: Booking) {
  return (
    b.items?.find((i) => i.svcName !== "Travel fee")?.svcName ||
    b.sub_service ||
    b.division ||
    "Service"
  );
}
function job(b: Booking) {
  const lead = data.staff.find((s) => s.id === b.crew_lead_id),
    late = lateMinutes(b),
    fee = travel(b.address);
  const time = b.scheduled_start_at
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Vancouver",
        hour: "numeric",
        minute: "2-digit",
      }).format(new Date(b.scheduled_start_at))
    : b.visit_time;
  return `<article class="job"><div class="timing"><strong>${esc(time)}</strong><p class="muted">${esc(b.visit_date)}</p>${!timeKnown(b) ? '<span class="chip amber">Time needed</span>' : ""}</div><div class="service">${link(detailPath(b), esc(service(b)), "job-title")}<p>${esc(b.customer_name)} <span class="muted">· ${esc(city(b.address) || "Check city")}</span></p><div class="chips">${fee === 35 ? '<span class="chip amber">+$35 travel</span>' : fee === null ? '<span class="chip gray">Check city</span>' : ""}${b.kind === "quote" ? '<span class="chip">Quote request</span>' : ""}</div></div><div><small>Crew lead</small><p><strong>${esc(lead?.name || "Unassigned")}</strong></p>${lead ? `<a class="call" href="tel:${esc(phone(lead.phone))}" aria-label="Call ${esc(lead.name)}">Call lead ↗</a>` : ""}</div><div class="chips">${chip(b)}${late ? `<span class="chip red">Not arrived · ${late} min late</span>` : ""}</div><div class="amount">${b.kind === "quote" ? "Quote" : money(b.total)}<small>${b.is_paid === true ? "Paid" : b.is_paid === false ? "Unpaid" : "Unknown"}</small></div></article>`;
}
function jobs(rows: Booking[]) {
  return rows.length
    ? `<div class="jobs">${rows.map(job).join("")}</div>`
    : '<p class="empty">No jobs to show.</p>';
}
function today() {
  const d = dashboard(data.bookings),
    sorted = [...d.jobs].sort((a, b) => timeOrder(a) - timeOrder(b));
  content.innerHTML = `<div class="cards"><section class="card purple"><h2>Today’s jobs</h2><div class="hero-number">${d.done}<small> / ${d.jobs.length} done</small></div><progress aria-label="Jobs completed today" value="${d.done}" max="${Math.max(1, d.jobs.length)}"></progress><div class="counts"><div><strong>${d.booked}</strong><span>Booked</span></div><div><strong>${d.late.length}</strong><span>Not arrived</span></div><div><strong>${d.onsite}</strong><span>On site</span></div><div><strong>${d.done}</strong><span>Done</span></div></div></section><section class="card"><h2>Money</h2><div class="money-row"><span>Earned today</span><strong>${money(d.earned)}</strong></div><div class="money-row"><span>Booked today</span><strong>${money(d.value)}</strong></div><div class="money-row"><span>Unpaid (all dates)</span><strong>${money(d.unpaidTotal)}</strong></div><small>CAD · Quotes and cancelled jobs excluded. Unknown payments excluded from unpaid.</small></section><section class="card"><h2>Needs attention</h2><div class="attention-row"><span>Unassigned today</span><strong>${d.unassigned.length}</strong></div>${d.late.map((b) => `<div class="attention-row">${link(detailPath(b), esc(data.staff.find((s) => s.id === b.crew_lead_id)?.name || "Unassigned crew"))}<span>${lateMinutes(b)} min late</span></div>`).join("")}<div class="attention-row">${link("/admin/bookings?tab=quotes", "Quote requests")}<strong>${d.quotes}</strong></div><div class="attention-row">${link("/admin/bookings?unpaid=1", "Unpaid jobs · all dates")}<strong>${d.unpaid.length} · ${money(d.unpaidTotal)}</strong></div></section></div><div class="section-head"><h2>Job list <span class="muted">· ${d.jobs.length}</span></h2>${link("/admin/bookings", "All bookings →")}</div>${jobs(sorted)}`;
}
let activeTab = new URLSearchParams(location.search).get("tab") || "upcoming";
function bookingList() {
  content.innerHTML = `<div class="tabs" aria-label="Booking categories">${[
    ["upcoming", "Upcoming"],
    ["quotes", "Quote requests"],
    ["past", "Past"],
    ["cancelled", "Cancelled"],
  ]
    .map(
      ([id, label]) =>
        `<button data-tab="${id}" aria-pressed="${activeTab === id}">${label}</button>`,
    )
    .join(
      "",
    )}</div><div class="filters"><label>Date from<input id="from" type="date"/></label><label>Date to<input id="to" type="date"/></label><label>Service<select id="service"><option value="">All services</option>${[
    ...new Set(data.bookings.map(service)),
  ]
    .sort()
    .map((s) => `<option>${esc(s)}</option>`)
    .join(
      "",
    )}</select></label><label>Payment<select id="payment"><option value="">All payments</option><option value="unpaid">Unpaid (all dates)</option><option value="paid">Paid</option><option value="unknown">Unknown</option></select></label></div><p id="result-count" class="muted" role="status"></p><div id="results"></div>`;
  const p = new URLSearchParams(location.search);
  if (p.has("unpaid")) {
    activeTab = "all";
    ($("payment") as HTMLSelectElement).value = "unpaid";
    content
      .querySelectorAll("[data-tab]")
      .forEach((b) => b.setAttribute("aria-pressed", "false"));
  }
  const filter = () => {
    const from = ($("from") as HTMLInputElement).value,
      to = ($("to") as HTMLInputElement).value,
      s = ($("service") as HTMLSelectElement).value,
      pay = ($("payment") as HTMLSelectElement).value,
      today = localParts().date;
    const rows = data.bookings
      .filter((b) => {
        const category =
          activeTab === "all"
            ? true
            : activeTab === "cancelled"
              ? b.status === "cancelled"
              : activeTab === "quotes"
                ? b.kind === "quote" &&
                  !["cancelled", "completed"].includes(b.status)
                : activeTab === "past"
                  ? b.kind === "booking" &&
                    b.status !== "cancelled" &&
                    (b.visit_date < today || b.status === "completed")
                  : b.kind === "booking" &&
                    b.status !== "cancelled" &&
                    b.status !== "completed" &&
                    b.visit_date >= today;
        return (
          category &&
          (!from || b.visit_date >= from) &&
          (!to || b.visit_date <= to) &&
          (!s || service(b) === s) &&
          (!pay ||
            (b.kind === "booking" &&
              b.status !== "cancelled" &&
              (pay === "paid"
                ? b.is_paid === true
                : pay === "unpaid"
                  ? b.is_paid === false
                  : b.is_paid == null)))
        );
      })
      .sort(
        (a, b) =>
          a.visit_date.localeCompare(b.visit_date) ||
          a.visit_time.localeCompare(b.visit_time),
      );
    $("results").innerHTML = jobs(rows);
    $("result-count").textContent =
      `${rows.length} results${activeTab === "all" ? " · All dates and categories" : ""}`;
  };
  content.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        activeTab = b.dataset.tab!;
        content
          .querySelectorAll("[data-tab]")
          .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        filter();
      }),
  );
  content
    .querySelectorAll("input,select")
    .forEach((el) => el.addEventListener("change", filter));
  filter();
}
function bookingDetail() {
  const id = new URLSearchParams(location.search).get("id"),
    b = data.bookings.find((b) => b.id === id);
  if (!b) {
    content.innerHTML = '<p class="empty">Booking not found.</p>';
    return;
  }
  content.innerHTML = `<p>${link("/admin/bookings", "← Bookings")}</p><div class="split"><div class="stack"><section class="panel"><h2>${esc(service(b))}</h2><div class="chips">${chip(b)}${b.kind === "quote" ? '<span class="chip">Quote request</span>' : ""}</div><dl class="detail-list"><dt>Customer</dt><dd>${link(customerPath(b.customer_phone), esc(b.customer_name))}<br/><a href="tel:${esc(phone(b.customer_phone))}">${esc(b.customer_phone)}</a><br/><a href="mailto:${esc(encodeURIComponent(b.customer_email))}">${esc(b.customer_email)}</a></dd><dt>Address</dt><dd>${esc(b.address || "Not supplied")}</dd><dt>Service</dt><dd>${esc([b.division, b.sub_service, b.tier].filter(Boolean).join(" · "))}</dd><dt>Visit</dt><dd>${esc(b.visit_date)} · ${esc(b.visit_time)}</dd><dt>Access notes</dt><dd>${esc(b.access_notes || "None")}</dd><dt>Customer notes</dt><dd>${esc(b.notes || "None")}</dd><dt>Quote details</dt><dd>${esc(b.description || "None")}${b.photos?.length ? `<p>${b.photos.length} photo(s) stored privately.</p>` : ""}</dd></dl></section><section class="panel"><h2>Service & add-ons</h2>${b.items.map((i) => `<div class="line-item"><span>${esc(i.svcName)}<br/><small>${esc([i.group, i.size, i.freq].filter(Boolean).join(" · "))}</small></span><strong>${money(i.price)}</strong></div>`).join("")}<div class="money-row"><strong>Stored total</strong><strong>${b.kind === "quote" ? "Quote pending" : money(b.total)}</strong></div><p class="muted">${travel(b.address) === 35 ? "+$35 travel applies. Any existing travel line is already included in the stored total." : travel(b.address) === 0 ? "No travel fee for this city." : "Check city before confirming travel."}</p></section></div><section class="panel"><h2>Manage booking</h2><form id="booking-form"><label class="field">Status<select name="status">${Object.entries(
    STATUS,
  )
    .map(
      ([k, v]) =>
        `<option value="${k}" ${b.status === k ? "selected" : ""}>${v}</option>`,
    )
    .join(
      "",
    )}</select></label><label class="field">Crew lead<select name="crew_lead_id"><option value="">Unassigned</option>${data.staff
    .filter((s) => s.active || s.id === b.crew_lead_id)
    .map(
      (s) =>
        `<option value="${esc(s.id)}" ${s.id === b.crew_lead_id ? "selected" : ""}>${esc(s.name)} · ${esc(s.role)}${!s.active ? " (inactive)" : ""}</option>`,
    )
    .join(
      "",
    )}</select></label><label class="field">Visit date<input name="visit_date" type="date" value="${esc(b.visit_date)}" required/></label><label class="field">Time / arrival window<input name="visit_time" value="${esc(b.visit_time)}" maxlength="80" required/></label><label class="field">Agreed start (Vancouver time)<input name="start_local" type="datetime-local" value="${b.scheduled_start_at ? localInput(b.scheduled_start_at) : ""}"/></label><small>Optional. Otherwise lateness starts at the end of the existing arrival window.</small><label class="field">Payment<select name="payment" ${b.kind === "quote" ? "disabled" : ""}><option value="unknown" ${b.is_paid == null ? "selected" : ""}>Unknown</option><option value="paid" ${b.is_paid === true ? "selected" : ""}>Paid</option><option value="unpaid" ${b.is_paid === false ? "selected" : ""}>Unpaid</option></select></label><label class="field">Internal notes<textarea name="admin_notes" maxlength="10000">${esc(b.admin_notes)}</textarea></label><div class="actions"><button class="primary" type="submit">Save changes</button><button type="button" class="danger" id="cancel" ${b.status === "cancelled" ? "disabled" : ""}>Cancel booking</button></div><p class="muted">Changes do not send SMS or email.</p></form></section></div>`;
  const form = $("booking-form") as HTMLFormElement;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form),
      status = String(f.get("status"));
    if (
      status === "cancelled" &&
      b.status !== "cancelled" &&
      !confirm("Cancel this booking?")
    )
      return;
    const paid = String(f.get("payment"));
    const start = String(f.get("start_local") || "");
    await mutation(form, async () => {
      if (start && start.slice(0, 10) !== String(f.get("visit_date")))
        throw new Error("Agreed start must be on the visit date.");
      if (!String(f.get("visit_time")).trim())
        throw new Error("Enter a time or arrival window.");
      await updateBooking(b.id, {
        status,
        crew_lead_id: String(f.get("crew_lead_id")) || null,
        visit_date: String(f.get("visit_date")),
        visit_time: String(f.get("visit_time")).trim(),
        scheduled_start_at: start ? fromVancouver(start) : null,
        admin_notes: String(f.get("admin_notes")),
        ...(b.kind === "quote"
          ? {}
          : {
              is_paid: paid === "unknown" ? null : paid === "paid",
              paid_at:
                paid === "paid" ? b.paid_at || new Date().toISOString() : null,
            }),
      });
    });
  };
  $("cancel").onclick = async () => {
    if (confirm("Cancel this booking?"))
      await mutation(form, () => updateBooking(b.id, { status: "cancelled" }));
  };
}
function localInput(iso: string) {
  const p = localParts(new Date(iso));
  return `${p.date}T${String(Math.floor(p.minutes / 60)).padStart(2, "0")}:${String(p.minutes % 60).padStart(2, "0")}`;
}
function fromVancouver(value: string) {
  // Solve the UTC instant against the named timezone rather than the device's zone.
  let instant = Date.parse(value + "Z");
  for (let i = 0; i < 3; i++) {
    const displayed = localInput(new Date(instant).toISOString());
    const delta = Date.parse(value + "Z") - Date.parse(displayed + "Z");
    if (!delta) return new Date(instant).toISOString();
    instant += delta;
  }
  if (localInput(new Date(instant).toISOString()) !== value)
    throw new Error(
      "That time does not exist in Vancouver due to the clock change. Choose another time.",
    );
  return new Date(instant).toISOString();
}
async function mutation(form: HTMLFormElement, fn: () => Promise<void>) {
  form
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((b) => (b.disabled = true));
  feedback.textContent = "Saving…";
  feedback.className = "";
  try {
    await fn();
    data = await load();
    render();
    feedback.textContent = demo ? "Saved in fixture mode only." : "Saved.";
  } catch (error) {
    feedback.textContent = (error as Error).message;
    feedback.className = "error";
  } finally {
    form
      .querySelectorAll<HTMLButtonElement>("button")
      .forEach((b) => (b.disabled = false));
  }
}
function customers() {
  content.innerHTML =
    '<div class="filters"><label>Search by name or phone<input id="search" type="search" placeholder="Name or phone number"/></label></div><p id="result-count" role="status" class="muted"></p><div id="results" class="stack"></div>';
  const filter = () => {
    const q = ($("search") as HTMLInputElement).value.toLowerCase().trim(),
      digits = q.replace(/\D/g, "");
    const rows = customerRows(data).filter(
      (c) =>
        c.name?.toLowerCase().includes(q) ||
        (digits ? c.phone.includes(digits) : c.phone.includes(q)),
    );
    $("result-count").textContent = `${rows.length} customers`;
    $("results").innerHTML = rows.length
      ? rows
          .map(
            (c) =>
              `<article class="panel customer-row"><div><h2>${link(customerPath(c.phone), esc(c.name || c.phone))}</h2><p>${esc(c.phone)} · ${esc(c.email)}</p></div><div>${(data.details.find((d) => d.phone === c.phone)?.tags || []).map((t) => `<span class="chip">${esc(t)}</span>`).join(" ")}<p class="muted">${history(data, c.phone, c.id).length} requests</p></div></article>`,
          )
          .join("")
      : '<p class="empty">No customers match.</p>';
  };
  $("search").addEventListener("input", filter);
  filter();
}
function customerDetail() {
  const p = phone(new URLSearchParams(location.search).get("phone") || ""),
    c = customerRows(data).find((c) => c.phone === p);
  if (!c) {
    content.innerHTML = '<p class="empty">Customer not found.</p>';
    return;
  }
  const rows = history(data, p, c.id),
    detail = data.details.find((d) => d.phone === p),
    places = data.places.filter((a) => a.customer_id === c.id),
    addresses = [...new Set(rows.map((b) => b.address).filter(Boolean))];
  content.innerHTML = `<p>${link("/admin/customers", "← Customers")}</p><div class="split"><div class="stack"><section class="panel"><h2>${esc(c.name || p)}</h2><p><a href="tel:${esc(p)}">${esc(p)}</a><br/><a href="mailto:${esc(encodeURIComponent(c.email))}">${esc(c.email)}</a><br/>${esc(c.company)}</p><div class="money-row"><span>Total spent · paid, non-cancelled jobs</span><strong>${money(rows.filter((b) => b.kind === "booking" && b.is_paid === true && b.status !== "cancelled").reduce((n, b) => n + b.total, 0))}</strong></div>${!c.id ? '<p class="muted">Booking contact. No saved My LIVO account.</p>' : ""}</section><section class="panel"><h2>Saved addresses</h2>${places.length ? places.map((a) => `<h3>${esc(a.label)}</h3><p>${esc(a.address)}<br/><small>${esc(a.access_notes)}</small></p>`).join("") : '<p class="muted">No saved addresses.</p>'}<h3>Addresses from requests</h3>${addresses.map((a) => `<p>${esc(a)}</p>`).join("") || "<p>None.</p>"}</section></div><section class="panel"><h2>Customer notes & tags</h2><form id="customer-form"><label class="field">Internal notes<textarea name="notes" maxlength="10000">${esc(detail?.notes)}</textarea></label><fieldset><legend>Tags</legend><div class="checkboxes">${TAGS.map((t) => `<label><input type="checkbox" name="tags" value="${t}" ${detail?.tags.includes(t) ? "checked" : ""}/>${t}</label>`).join("")}</div></fieldset><div class="actions"><button class="primary">Save customer details</button></div></form></section></div><div class="section-head"><h2>Job & request history</h2></div>${jobs(rows)}`;
  const form = $("customer-form") as HTMLFormElement;
  form.onsubmit = (e) => {
    e.preventDefault();
    const f = new FormData(form);
    void mutation(form, () =>
      saveDetails({
        phone: p,
        notes: String(f.get("notes")),
        tags: f.getAll("tags").map(String),
      }),
    );
  };
}
function render() {
  (
    ({
      today,
      bookings: bookingList,
      "booking-detail": bookingDetail,
      customers,
      "customer-detail": customerDetail,
    })[page] || today
  )();
  // Nested options and saved textarea values must not become part of a field name.
  content.querySelectorAll("label").forEach((label) => {
    const control = label.querySelector("select,input,textarea");
    const name = [...label.childNodes]
      .filter((n) => n.nodeType === Node.TEXT_NODE)
      .map((n) => n.textContent)
      .join("")
      .trim();
    if (control && name) control.setAttribute("aria-label", name);
  });
}
async function login() {
  const { data: auth } = await db.auth.getUser();
  if (auth.user) {
    if (isAdmin(auth.user)) {
      location.replace("/admin");
      return;
    }
    location.replace("/");
    return;
  }
  content.innerHTML = `<section class="panel login"><h2>Admin sign in</h2><p class="muted">Use your LIVO admin email and password.</p><form id="login-form"><label class="field">Email<input name="email" type="email" autocomplete="username" required/></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required/></label><button class="primary" type="submit">Sign in</button></form>${!["livoland.com", "www.livoland.com"].includes(location.hostname) ? '<p class="login-note"><a href="/admin?demo=1">Explore example data →</a><br/>Fixture mode makes no Supabase requests.</p>' : ""}</section>`;
  feedback.textContent = "";
  content.hidden = false;
  const form = $("login-form") as HTMLFormElement;
  form.onsubmit = async (e) => {
    e.preventDefault();
    const button = form.querySelector("button")!;
    button.disabled = true;
    feedback.textContent = "Signing in…";
    const f = new FormData(form);
    try {
      const { data, error } = await db.auth.signInWithPassword({
        email: String(f.get("email")),
        password: String(f.get("password")),
      });
      if (error) throw error;
      if (!isAdmin(data.user)) {
        await db.auth.signOut({ scope: "local" });
        location.replace("/");
        return;
      }
      location.assign("/admin");
    } catch (error) {
      feedback.textContent = (error as Error).message;
      feedback.className = "error";
      button.disabled = false;
    }
  };
}
async function boot() {
  $("date-label").textContent = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    weekday: "long",
    month: "long",
    day: "numeric",
  }).format(new Date());
  if (page === "login") {
    await login();
    return;
  }
  if (!(await guard())) return;
  if (demo) {
    $("environment").textContent =
      "EXAMPLE DATA · Changes stay in this browser session. No live database requests.";
    $("environment").className = "banner";
    $("environment").hidden = false;
    document
      .querySelectorAll<HTMLAnchorElement>("a[data-nav],a.brand")
      .forEach((a) => (a.href = adminHref(a.getAttribute("href")!)));
  } else if (
    !["livoland.com", "www.livoland.com"].includes(location.hostname)
  ) {
    $("environment").textContent =
      "LIVE DATABASE · This preview reads and writes live Supabase data when you save.";
    $("environment").className = "banner";
    $("environment").hidden = false;
  }
  $("logout").hidden = false;
  $("logout").onclick = async () => {
    clearInterval(timer);
    content.hidden = true;
    if (!demo) await db.auth.signOut({ scope: "local" });
    location.assign("/admin/login");
  };
  if (!demo)
    db.auth.onAuthStateChange((event, session) => {
      if (event === "SIGNED_OUT" || (session && !isAdmin(session.user))) {
        content.hidden = true;
        clearInterval(timer);
        location.replace("/");
      }
    });
  data = await load();
  render();
  feedback.textContent = "";
  content.hidden = false;
  if (page === "today")
    timer = setInterval(() => {
      today();
    }, 60000);
  document.addEventListener("visibilitychange", () => {
    if (!document.hidden && !demo) void guard();
  });
}
boot().catch((error) => {
  feedback.className = "error";
  feedback.textContent = (error as Error).message;
});
