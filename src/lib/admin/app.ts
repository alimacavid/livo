import { plural } from "./plural";
import { passwordRecovery } from "./password-recovery";
import {phoneControl,installPhoneControls} from "./phone-control";
import {loadRoster} from "./roster-data";
import {setPhotoRoster,teamPhotos} from "./team-photos";
import {attachSmartSearch, appendHighlight, searchDetail} from "./smart-search";
import {searchItems} from "./search-model";
import {bookingSearchItem,customerSearchItems} from "./search-records";
import {globalSearchItems} from "./search-data";
import { removable, sortBookings, archiveCsv } from "./booking-cleanup";
import { removeBookings, archiveBookings } from "./data";
import { confirmRemoval } from "./confirm";
import { bookingEditIdentity } from "./booking-edit";
import { ROSTER_SERVICES } from "./roster-catalog";
import { serviceOf } from "./roster-model";
import { adminReturnPath, adminLoginPath } from "./auth-routing";
import { attachBookingMessages, renderMessages } from "./messages-ui";
import {
  renderSchedule,
  renderPeople,
  renderTeamUp,
  attachTeamAssignment,
} from "./roster-ui";
import { notifyCancellation } from "./cancel-notify";
import { confirmBooking } from "./confirm";
import { keepSignedIn } from "./session-storage";
import { renderNewBooking } from "./new-booking-form";
import { icon } from "./icons";
import {
  db,
  demo,
  guard,
  load,
  updateBooking,
  deleteBooking,
  saveDetails,
  adminHref,
} from "./data";
import {
  STATUS,
  TAGS,
  money,
  phone,
  city,
  bookingTravel,
  formatAddress,
  localParts,
  lateMinutes,
  timeKnown,
  timeOrder,
  dashboard,
  customerRows,
  history,
  isAdmin,
  bookingMatchesTab,
  priceBreakdown,
  bookingServiceName,
  bookingStartTime,
  bookingWindow,
  type Booking,
  type Data,
} from "./model";
const $ = <T extends HTMLElement = HTMLElement>(id: string) =>
  document.getElementById(id) as T;
const content = $("content"),
  feedback = $("feedback");
const page = document.body.dataset.page!;
installPhoneControls();
let data: Data;
let timer: ReturnType<typeof setInterval>;
let photosRefreshedAt=Date.now();
let loggingOut = false;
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

content.addEventListener("click", async event => {
  const button = event.target instanceof Element ? event.target.closest<HTMLButtonElement>("[data-archive-booking], [data-restore-booking]") : null;
  if (!button || button.disabled) return;
  button.disabled = true;
  const archiving = !!button.dataset.archiveBooking;
  const filters = [...content.querySelectorAll<HTMLInputElement | HTMLSelectElement>(".filters input[id], .filters select[id], #archive-search")].map(el => ({id:el.id,value:el.value}));
  try {
    await archiveBookings([button.dataset.archiveBooking || button.dataset.restoreBooking!], archiving);
    data = await load(); render();
    for (const filter of filters) { const el = document.getElementById(filter.id) as HTMLInputElement | null; if (el) el.value = filter.value; }
    if (filters.length) document.getElementById(filters[0].id)?.dispatchEvent(new Event("change", {bubbles:true}));
    feedback.className = "";
    feedback.textContent = archiving ? "Booking archived. History kept." : "Booking restored.";
  } catch (error) { feedback.className = "error"; feedback.textContent = (error as Error).message; }
  finally { button.disabled = false; }
});
function bookingActions(b: Booking) {
  return b.archived_at
    ? `<button type="button" class="primary" data-restore-booking="${esc(b.id)}">Restore</button>`
    : removable(b, localParts().date) ? `<button type="button" class="primary" data-archive-booking="${esc(b.id)}">Archive</button>` : "";
}
function bookingMore(b: Booking) {
  return `${!b.archived_at && b.status !== "cancelled" ? `<button type="button" class="cancel-menu" data-cancel-booking="${esc(b.id)}">Cancel</button>` : ""}${removable(b, localParts().date) ? `<button type="button" class="cancel-menu" data-delete-booking="${esc(b.id)}">Delete permanently</button>` : ""}`;
}
content.addEventListener("click", async (event) => {
  const button = (
    event.target instanceof Element
      ? event.target.closest("[data-cancel-booking], [data-delete-booking]")
      : null
  ) as HTMLButtonElement | null;
  if (!button || button.disabled) return;
  const booking = data.bookings.find(
    (b) =>
      b.id === (button.dataset.cancelBooking || button.dataset.deleteBooking),
  );
  const deleting = !!button.dataset.deleteBooking;
  if (
    !booking ||
    (deleting
      ? !removable(booking, localParts().date)
      : booking.status === "cancelled")
  )
    return;
  const confirmation = await confirmBooking(booking, deleting);
  if (!confirmation) return;
  button.disabled = true;
  feedback.className = "";
  feedback.textContent = deleting ? "Deleting booking…" : "Cancelling booking…";
  const filters = [
    ...content.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
      ".filters input[id],.filters select[id]",
    ),
  ].map((el) => ({ id: el.id, value: el.value }));
  try {
    if (deleting) await deleteBooking(booking.id);
    else await updateBooking(booking.id, { status: "cancelled" });
    const notice = deleting
      ? ""
      : await notifyCancellation(booking.id, confirmation.notifyCustomer);
    if (deleting && page === "booking-detail") {
      location.assign(
        adminHref(
          `/admin/bookings?tab=${booking.visit_date < localParts().date ? "past" : "cancelled"}`,
        ),
      );
      return;
    }
    data = await load();
    render();
    for (const filter of filters) {
      const el = document.getElementById(filter.id) as
        HTMLInputElement | HTMLSelectElement | null;
      if (el) el.value = filter.value;
    }
    if (filters.length)
      document
        .getElementById(filters[0].id)
        ?.dispatchEvent(new Event("change", { bubbles: true }));
    feedback.textContent = deleting ? "Booking permanently deleted." : notice;
  } catch (error) {
    button.disabled = false;
    feedback.className = "error";
    feedback.textContent = (error as Error).message;
  }
});

function customerBookings(rows: Booking[]) {
  if (!rows.length) return '<p class="empty">No bookings yet.</p>';
  return `<div class="customer-bookings"><div class="customer-bookings-head" aria-hidden="true"><span>Date</span><span>Service</span><span>Status</span><span>Amount</span></div>${[
    ...rows,
  ]
    .sort((a, b) => b.visit_date.localeCompare(a.visit_date))
    .map((b) =>
      link(
        detailPath(b),
        `<time datetime="${esc(b.visit_date)}">${esc(b.visit_date)}</time><span class="customer-booking-service">${esc(service(b))}</span>${chip(b)}<strong>${money(b.total)}</strong>`,
        "customer-booking-row",
      ),
    )
    .join("")}</div>`;
}
function chip(b: Booking) {
  const cls =
    b.status === "completed"
      ? "green"
      : b.status === "in progress"
        ? "amber"
        : b.status === "cancelled"
          ? "gray"
          : "purple-chip";
  return `<span class="chip ${cls}">${icon(b.status === "completed" ? "check" : b.status === "in progress" ? "clock" : "calendar")}${esc(STATUS[b.status as keyof typeof STATUS] || b.status)}</span>`;
}

function service(b: Booking) {
  return bookingServiceName(b);
}
function job(b: Booking, index = 1) {
  const lead = data.staff.find((s) => s.id === b.crew_lead_id),
    late = lateMinutes(b),
    fee = bookingTravel(b);
  const start = bookingStartTime(b);
  const time = bookingWindow(b) === "Evening (old)" ? "Evening (old)" : start
    ? new Intl.DateTimeFormat("en-CA", {
        timeZone: "America/Vancouver",
        hour: "numeric",
        minute: "2-digit",
      }).format(start)
    : bookingWindow(b) || "Time needed";
  const division = typeof b.division === "string" ? b.division : "";
  const glyph = division.includes("junk")
    ? "truck"
    : division.includes("commercial")
      ? "building"
      : division.includes("airbnb")
        ? "key"
        : division.includes("detail")
          ? "sparkles"
          : "broom";
  return `<article class="job" role="row" data-booking-id="${esc(b.id)}"><div class="job-number" role="cell"><span>${index}</span></div><div class="service" role="cell"><span class="service-glyph">${icon(glyph)}</span><div>${link(detailPath(b), esc(service(b)), "job-title")}<div class="chips">${fee === 35 ? '<span class="chip travel-chip">+$35 travel</span>' : fee === null && b.address?.trim() ? '<span class="chip gray">Check city</span>' : ""}${b.kind === "quote" ? '<span class="chip gray">Quote request</span>' : ""}</div></div></div><div class="job-customer" role="cell"><span>${esc(b.customer_name)}</span>${phoneControl(b.customer_phone,b.customer_name)}<small>${esc(b.address?.trim() ? b.city || city(b.address) || "Unknown area" : "No address")}</small></div><div class="timing" role="cell"><strong>${esc(time)}</strong><small class="job-date">${esc(b.visit_date)}</small>${!timeKnown(b) ? '<span class="chip amber">Time needed</span>' : ""}</div><div class="crew" role="cell">${teamPhotos(b)}<div class="crew-line">${icon("person", "crew-person")}<span class="crew-label">Crew:</span><span class="${lead ? "" : "unassigned"}">${esc(lead?.name || (b.crew_lead_id ? "Unknown crew" : "Unassigned"))}</span>${lead ? phoneControl(lead.phone,lead.name) : ""}</div>${late ? `<span class="late-tag">${icon("alert")}${late} min late</span>` : ""}</div><div class="job-status" role="cell">${chip(b)}</div><div class="amount" role="cell"><strong>${b.kind === "quote" ? "Quote" : money(b.total)}</strong><span class="chip payment-chip ${b.is_paid === true ? "green" : b.is_paid === false ? "red" : "gray"}">${b.is_paid === true ? "Paid" : b.is_paid === false ? "Unpaid" : "Unknown"}</span></div><div class="job-menu" role="cell">${bookingActions(b)}<details><summary aria-label="More booking options for ${esc(b.customer_name)}">${icon("more")}</summary><div>${link(detailPath(b), "Open booking")}${bookingMore(b)}</div></details></div></article>`;
}
function renderJob(b: Booking, index: number) {
  try {
    return job(b, index);
  } catch (error) {
    // A bad optional field must not suppress this row, let alone the whole list.
    // Do not log the customer payload. Keep the original ID available to open.
    console.error("Could not display optional booking details", b.id, error);
    return `<article class="job" role="row" data-booking-id="${esc(b.id)}"><div class="job-number" role="cell"><span>${index}</span></div><div class="service" role="cell">${link(detailPath(b), "Unknown service", "job-title")}<span class="chip amber">Some details unavailable</span></div><div class="job-customer" role="cell">${esc(b.customer_name || "Unknown customer")}</div><div class="timing" role="cell">Time needed</div><div class="crew" role="cell">Unknown crew</div><div class="job-status" role="cell"><span class="chip gray">Unknown</span></div><div class="amount" role="cell"><strong>${money(b.total)}</strong><span class="chip gray">Unknown</span></div><div class="job-menu" role="cell">${link(detailPath(b), "Open booking")}</div></article>`;
  }
}
function jobs(rows: Booking[]) {
  return rows.length
    ? `<div class="job-table" role="table" aria-label="Jobs"><div class="jobs-header" role="row">${["#", "Service", "Customer / Location", "Time", "Crew Lead", "Status", "Amount", "Options"].map((h, i) => `<span role="columnheader" class="${i === 7 ? "sr-only" : ""}">${h}</span>`).join("")}</div><div class="jobs" role="rowgroup">${rows.map((b, i) => renderJob(b, i + 1)).join("")}</div></div>`
    : '<p class="empty">No jobs to show.</p>';
}
function today() {
  const d = dashboard(data.bookings),
    sorted = [...d.jobs].sort((a, b) => timeOrder(a) - timeOrder(b));
  const attentionRows = [
    d.unassigned.length
      ? `<div class="attention-row">${icon("alert")}${link("/admin/bookings", `<span>${d.unassigned.length} job${d.unassigned.length === 1 ? "" : "s"} unassigned</span>${icon("arrow")}`)} </div>`
      : "",
    ...d.late.map(
      (b) =>
        `<div class="attention-row">${icon("clock")}${link(detailPath(b), `<span>${esc(data.staff.find((s) => s.id === b.crew_lead_id)?.name || "Unassigned crew")}<small>${lateMinutes(b)} min late</small></span>${icon("arrow")}`)}</div>`,
    ),
    d.quotes
      ? `<div class="attention-row amber-row">${icon("message")}${link("/admin/bookings?tab=quotes", `<span>${plural(d.quotes, 'quote request')}</span>${icon("arrow")}`)}</div>`
      : "",
    d.unpaid.length
      ? `<div class="attention-row amber-row">${icon("tag")}${link("/admin/bookings?unpaid=1", `<span>${d.unpaid.length} unpaid job${d.unpaid.length === 1 ? "" : "s"} · ${money(d.unpaidTotal)}<small>All dates</small></span>${icon("arrow")}`)}</div>`
      : "",
  ].filter(Boolean);
  content.innerHTML = `<div class="dashboard-grid"><div class="overview"><section class="card jobs-total"><div class="total-label"><h2>Today's Jobs</h2>${icon("broom")}</div><div class="total-main"><div class="hero-number">${d.jobs.length}</div><div class="mobile-revenue"><span>Earned <strong>${money(d.earned)}</strong></span><span>Booked <strong>${money(d.value)}</strong></span></div></div><p class="progress-label">${d.done} done <span>·</span> ${d.jobs.length - d.done} to go</p><progress aria-label="Jobs completed today" value="${d.done}" max="${Math.max(1, d.jobs.length)}"></progress></section><section class="status-boxes" aria-label="Today's job status counts">${[
    ["booked", "Booked", d.booked, "calendar"],
    ["not-arrived", "Not arrived", d.late.length, "clock"],
    ["on-site", "On site", d.onsite, "clock"],
    ["done", "Done", d.done, "check"],
  ]
    .map(
      ([cls, label, count, glyph]) =>
        `<div class="status-box ${cls}"><span class="status-icon">${icon(String(glyph))}</span><strong>${count}</strong><span class="status-label">${label}</span></div>`,
    )
    .join(
      "",
    )}</section><section class="card revenue"><h2>Revenue</h2><div class="revenue-values"><div><span>Earned today (paid)</span><strong>${money(d.earned)}</strong></div><div><span>Booked today</span><strong>${money(d.value)}</strong></div></div><div class="unpaid-summary"><span>Unpaid (all dates)</span><strong>${money(d.unpaidTotal)}</strong></div></section></div><section class="card attention ${attentionRows.length?"attention-active":"attention-clear"}"><h2>Needs attention <span>· ${attentionRows.length}</span></h2><div class="attention-items">${attentionRows.join("") || '<p class="muted" role="status">All clear</p>'}</div></section></div><section class="today-jobs"><div class="section-head"><h2>Today's jobs</h2><div class="table-actions">${link("/admin/bookings?tab=quotes", `Quote requests <span>${d.quotes}</span>`, "button quote-button")}${link("/admin/bookings/new", `${icon("plus")}New booking`, "button new-booking")}</div></div>${jobs(sorted)}</section>`;
}

const tabSorts = new Map<string, string>();
let activeTab = new URLSearchParams(location.search).get("tab") || "upcoming";
function bookingList() {
  content.innerHTML = `<div class="list-toolbar">${link("/admin/bookings/new", `${icon("plus")}New booking`, "button new-booking")}</div><div class="tabs" aria-label="Booking categories">${[
    ["upcoming", "Upcoming"],
    ["quotes", "Quote requests"],
    ["past", "Past"],
    ["cancelled", "Cancelled"],
    ["archive", "Archive"],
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
    )}</select></label><label>Payment<select id="payment"><option value="">All payments</option><option value="unpaid">Unpaid (all dates)</option><option value="paid">Paid</option><option value="unknown">Unknown</option></select></label></div><label class="archive-search" id="archive-search-label">Search bookings<input id="archive-search" type="search" placeholder="Customer, service, date or address"/></label><button type="button" id="export-archive" hidden>Export CSV</button><div class="booking-sort" role="group" aria-label="Sort bookings"><button data-sort="newest">Newest first</button><button data-sort="oldest">Oldest first</button></div><div id="bulk-actions"></div><p id="result-count" class="muted" role="status"></p><div id="results"></div>`;
  const p = new URLSearchParams(location.search);
  let shortcutPayment = p.has("unpaid");
  if (shortcutPayment) {
    activeTab = "all";
    ($("payment") as HTMLSelectElement).value = "unpaid";
    content
      .querySelectorAll("[data-tab]")
      .forEach((b) => b.setAttribute("aria-pressed", "false"));
  }
  const selected = new Set<string>();
  const sortOrder = () => {
    if (tabSorts.has(activeTab)) return tabSorts.get(activeTab)!;
    try {
      return (
        localStorage.getItem(`livo-booking-sort-${activeTab}`) ||
        (activeTab === "upcoming" ? "oldest" : "newest")
      );
    } catch {
      return activeTab === "upcoming" ? "oldest" : "newest";
    }
  };
  const filter = () => {
    const from = ($("from") as HTMLInputElement).value,
      to = ($("to") as HTMLInputElement).value,
      s = ($("service") as HTMLSelectElement).value,
      pay = ($("payment") as HTMLSelectElement).value,
      today = localParts().date;
    const rows = data.bookings.filter((b) => {
      const category = bookingMatchesTab(b, activeTab, today);
      const query = ($("archive-search") as HTMLInputElement).value.trim();
      const matchesSearch = query.length < 2 || searchItems([bookingSearchItem(b)],query).length > 0;
      return (
        category && matchesSearch &&
        (!from || b.visit_date >= from) &&
        (!to || b.visit_date <= to) &&
        (!s || service(b) === s) &&
        (!pay ||
          (b.kind === "booking" &&
            (activeTab !== "all" || b.status !== "cancelled") &&
            (pay === "paid"
              ? b.is_paid === true
              : pay === "unpaid"
                ? b.is_paid === false
                : b.is_paid == null)))
      );
    });
    const sorted = sortBookings(rows, activeTab, sortOrder());
    ($("archive-search-label").firstChild as Text).textContent = activeTab === "archive" ? "Search archive" : "Search bookings";
    $("export-archive").hidden = activeTab !== "archive";
    ($("export-archive") as HTMLButtonElement).disabled = !rows.length;
    $("export-archive").onclick = () => {
      const url = URL.createObjectURL(new Blob([archiveCsv(sorted)], {type:"text/csv;charset=utf-8"}));
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `livo-archive-${localParts().date}.csv`;
      anchor.click(); setTimeout(() => URL.revokeObjectURL(url), 1000);
    };
    content
      .querySelectorAll<HTMLButtonElement>("[data-sort]")
      .forEach((b) =>
        b.setAttribute("aria-pressed", String(b.dataset.sort === sortOrder())),
      );
    $("result-count").textContent =
      `${plural(rows.length, 'result')} · ${data.bookings.filter(b => activeTab === "archive" ? !!b.archived_at : !b.archived_at).length} loaded${activeTab === "all" ? " · All dates and categories" : ""}`;
    const filteredEmpty = !rows.length && !!(from || to || s || pay || ($("archive-search") as HTMLInputElement).value);
    $("results").innerHTML = filteredEmpty
      ? '<div class="empty filter-empty"><p>No jobs match these filters</p><button type="button" id="clear-filters">Clear filters</button></div>'
      : jobs(sorted);
    for (const id of selected)
      if (!rows.some((b) => b.id === id)) selected.delete(id);
    $("bulk-actions").innerHTML =
      ["past", "cancelled", "archive"].includes(activeTab) && rows.length
        ? `<div class="bulk-bookings"><label><input type="checkbox" id="select-all-past"/>Select all shown</label><span id="selected-count"></span><button type="button" class="primary" id="archive-selected">${activeTab === "archive" ? "Restore selected" : "Archive selected"}</button><details class="booking-more"><summary>More</summary><button type="button" class="danger" id="remove-selected">Delete permanently</button></details></div>`
        : "";
    const updateSelection = () => {
      if (!$("remove-selected")) return;
      ($("remove-selected") as HTMLButtonElement).disabled = !selected.size;
      ($("archive-selected") as HTMLButtonElement).disabled = !selected.size;
      $("selected-count").textContent = `${selected.size} selected`;
      const all = $("select-all-past") as HTMLInputElement;
      all.checked = selected.size === rows.length;
      all.indeterminate = selected.size > 0 && selected.size < rows.length;
    };
    if (["past", "cancelled", "archive"].includes(activeTab)) {
      content
        .querySelectorAll<HTMLElement>("#results [data-booking-id]")
        .forEach((row) => {
          const id = row.dataset.bookingId!;
          const label = document.createElement("label");
          label.className = "booking-selection";
          const input = document.createElement("input");
          input.type = "checkbox";
          input.checked = selected.has(id);
          input.setAttribute(
            "aria-label",
            `Select booking for ${rows.find((b) => b.id === id)?.customer_name}`,
          );
          input.onchange = () => {
            input.checked ? selected.add(id) : selected.delete(id);
            updateSelection();
          };
          label.append(input);
          row.querySelector(".service")?.prepend(label);
        });
      $("select-all-past")?.addEventListener("change", (event) => {
        const checked = (event.target as HTMLInputElement).checked;
        rows.forEach((b) =>
          checked ? selected.add(b.id) : selected.delete(b.id),
        );
        filter();
      });
      $("archive-selected")?.addEventListener("click", async () => {
        const button = $("archive-selected") as HTMLButtonElement;
        const ids = [...selected], archiving = activeTab !== "archive";
        if (!ids.length) return;
        button.disabled = true;
        try {
          await archiveBookings(ids, archiving);
          feedback.className = ""; feedback.textContent = `${ids.length} booking${ids.length === 1 ? "" : "s"} ${archiving ? "archived. History kept." : "restored."}`;
        } catch (error) { feedback.className = "error"; feedback.textContent = (error as Error).message; }
        finally {
          try { data = await load(); selected.clear(); filter(); }
          catch (error) { feedback.className = "error"; feedback.textContent += ` Could not refresh: ${(error as Error).message}`; button.disabled = false; }
        }
      });
      $("remove-selected")?.addEventListener("click", async () => {
        const ids = [...selected];
        if (!ids.length || !(await confirmRemoval(ids.length))) return;
        ($("remove-selected") as HTMLButtonElement).disabled = true;
        try {
          await removeBookings(ids, activeTab === "past");
          feedback.className = "";
          feedback.textContent = `${ids.length} booking${ids.length === 1 ? "" : "s"} permanently removed.`;
        } catch (error) {
          feedback.className = "error";
          feedback.textContent = (error as Error).message;
        } finally {
          try {
            data = await load();
            selected.clear();
            filter();
          } catch (error) {
            feedback.className = "error";
            feedback.textContent += ` Could not refresh bookings: ${(error as Error).message}`;
            const retry = $("remove-selected") as HTMLButtonElement | null;
            if (retry) retry.disabled = false;
          }
        }
      });
      updateSelection();
    }
    $("clear-filters")?.addEventListener("click", () => {
      for (const id of ["from", "to", "service", "payment", "archive-search"])
        ($(id) as HTMLInputElement | HTMLSelectElement).value = "";
      shortcutPayment = false;
      const url = new URL(location.href);
      url.searchParams.delete("unpaid");
      url.searchParams.set("tab", activeTab);
      window.history.replaceState(window.history.state, "", url);
      filter();
      $("from").focus();
    });
  };
  content.querySelectorAll<HTMLButtonElement>("[data-tab]").forEach(
    (b) =>
      (b.onclick = () => {
        activeTab = b.dataset.tab!;
        selected.clear();
        // The attention-card shortcut must not silently constrain a tab chosen
        // afterwards. Legacy NULL payments would otherwise hide all 32 rows.
        if (shortcutPayment) {
          ($("payment") as HTMLSelectElement).value = "";
          shortcutPayment = false;
        }
        const url = new URL(location.href);
        url.searchParams.delete("unpaid");
        url.searchParams.set("tab", activeTab);
        window.history.replaceState(window.history.state, "", url);
        content
          .querySelectorAll("[data-tab]")
          .forEach((x) => x.setAttribute("aria-pressed", String(x === b)));
        filter();
      }),
  );
  content.querySelectorAll("input,select").forEach((el) =>
    el.addEventListener("change", () => {
      if (el.id === "payment") shortcutPayment = false;
      filter();
    }),
  );
  content.querySelectorAll<HTMLButtonElement>("[data-sort]").forEach(
    (button) =>
      (button.onclick = () => {
        tabSorts.set(activeTab, button.dataset.sort!);
        try {
          localStorage.setItem(
            `livo-booking-sort-${activeTab}`,
            button.dataset.sort!,
          );
        } catch {}
        filter();
      }),
  );
  const bookingSearch = $("archive-search") as HTMLInputElement;
  const queryParam = new URLSearchParams(location.search).get("q"); if(queryParam)bookingSearch.value=queryParam;
  attachSmartSearch(bookingSearch, {label:"Bookings",items:()=>data.bookings.filter(b=>bookingMatchesTab(b,activeTab,localParts().date)).map(bookingSearchItem),onQuery:filter,onSelect:item=>location.assign(adminHref(item.href!)),onSeeAll:()=>{$("results").scrollIntoView({block:"start"});}});
  filter();
}
function priceDetails(b: Booking) {
  const p = priceBreakdown(b);
  const amount = (n: number) =>
    Number.isFinite(n)
      ? new Intl.NumberFormat("en-CA", {
          style: "currency",
          currency: "CAD",
          maximumFractionDigits: 2,
          minimumFractionDigits: 0,
        }).format(n)
      : "Unknown";
  return (
    p.items
      .map(
        (i) =>
          `<div class="line-item"><span>${esc(i.svcName)}<br/><small>${esc([i.group, i.size, i.freq].filter(Boolean).join(" · "))}</small></span><strong>${amount(i.price)}</strong></div>`,
      )
      .join("") +
    (!p.hasTravel
      ? `<div class="line-item"><span>Travel fee${p.fee === 35 ? " (based on address)" : ""}</span><strong>${p.fee === null ? (b.address?.trim() ? "City needed" : "No address") : amount(p.fee)}</strong></div>`
      : "") +
    (p.showDiscount
      ? `<div class="line-item"><span>First-time discount (30%)</span><strong>${amount(-p.discount)}</strong></div>`
      : "") +
    (p.missingPrices
      ? '<p class="muted">Some item prices are unavailable. The difference below compares known prices with the stored total.</p>'
      : "") +
    (p.difference
      ? `<p class="price-difference">Price difference: ${amount(p.difference)}</p>`
      : "") +
    `<div class="money-row"><strong>Stored total</strong><strong>${amount(b.total)}</strong></div>`
  );
}
function bookingDetail() {
  const id = new URLSearchParams(location.search).get("id"),
    b = data.bookings.find((b) => b.id === id);
  if (!b) {
    content.innerHTML = '<p class="empty">Booking not found.</p>';
    return;
  }
  content.innerHTML = `<p>${link("/admin/bookings", "← Bookings")}</p><div class="split"><div class="stack"><section class="panel"><h2>${esc(service(b))}</h2><div class="chips">${chip(b)}${b.kind === "quote" ? '<span class="chip">Quote request</span>' : ""}</div><dl class="detail-list"><dt>Customer</dt><dd>${link(customerPath(b.customer_phone), esc(b.customer_name))}<br/>${phoneControl(b.customer_phone,b.customer_name)}<br/>${b.customer_email ? `<a href="mailto:${esc(encodeURIComponent(b.customer_email))}">${esc(b.customer_email)}</a>` : "<span class=muted>No email provided</span>"}</dd><dt>Address</dt><dd>${esc(formatAddress(b) || "No address")}</dd><dt>Service</dt><dd>${esc([b.division, b.sub_service, b.tier].filter(Boolean).join(" · "))}</dd><dt>Visit</dt><dd>${esc(b.visit_date)} · ${esc(b.visit_time === "Evening" ? "Evening (old)" : b.visit_time)}</dd><dt>Access notes</dt><dd>${esc(b.access_notes || "None")}</dd><dt>Booking notes</dt><dd>${esc(b.notes || "None")}</dd><dt>Quote details</dt><dd>${esc(b.description || "None")}${b.photos?.length ? `<p>${b.photos.length} photo(s) stored privately.</p>` : ""}</dd></dl></section><section class="panel"><h2>Service & add-ons</h2>${priceDetails(b)}</section></div><section class="panel"><h2>Manage booking</h2><form id="booking-form"><label class="field">Status<select name="status">${Object.entries(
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
    )}</select></label><label class="field">Service for scheduling<select name="admin_service_id" required><option value="">Choose a service</option>${ROSTER_SERVICES.map((s) => `<option value="${esc(s.id)}" ${s.id === serviceOf(b, ROSTER_SERVICES) ? "selected" : ""}>${esc(s.name)}</option>`).join("")}</select></label><label class="field">Visit date<input name="visit_date" type="date" min="${localParts().date}" value="${esc(b.visit_date)}" required/></label><label class="field">Time / arrival window<input name="visit_time" value="${esc(b.visit_time === "Evening" ? "Evening (old)" : b.visit_time)}" maxlength="80" required/></label><label class="field">Agreed start (Vancouver time)<input name="start_local" type="datetime-local" value="${b.scheduled_start_at ? localInput(b.scheduled_start_at) : ""}"/></label><small>Optional. Otherwise lateness starts at the end of the existing arrival window.</small><label class="field">Payment<select name="payment" ${b.kind === "quote" ? "disabled" : ""}><option value="unknown" ${b.is_paid == null ? "selected" : ""}>Unknown</option><option value="paid" ${b.is_paid === true ? "selected" : ""}>Paid</option><option value="unpaid" ${b.is_paid === false ? "selected" : ""}>Unpaid</option></select></label><label class="field">Internal notes<textarea name="admin_notes" maxlength="10000">${esc(b.admin_notes)}</textarea></label><div class="actions"><button class="primary" type="submit">Save changes</button></div><p class="muted">Only cancellation can send customer notices, after confirmation.</p><div class="cancel-row">${bookingActions(b)}<details class="booking-more"><summary>More</summary><div>${removable(b, localParts().date) ? `<button type="button" class="danger" data-delete-booking="${esc(b.id)}">Delete permanently</button>` : ""}${!b.archived_at && b.status !== "cancelled" ? '<button type="button" class="danger" id="cancel">Cancel booking</button>' : ""}</div></details></div></form></section></div>`;
  attachBookingMessages(b, data);
  attachTeamAssignment(b);
  const form = $("booking-form") as HTMLFormElement;
  const editDate = form.elements.namedItem("visit_date") as HTMLInputElement;
  editDate.onfocus = () => {
    editDate.min = localParts().date;
  };
  editDate.oninput = () => editDate.setCustomValidity("");
  editDate.addEventListener("invalid", () => {
    editDate.setCustomValidity(
      "Choose today or a later date (Vancouver time).",
    );
    feedback.textContent = "Choose today or a later date (Vancouver time).";
    feedback.className = "error";
  });

  form.onsubmit = async (e) => {
    e.preventDefault();
    const f = new FormData(form),
      status = String(f.get("status"));
    const cancelling = status === "cancelled" && b.status !== "cancelled";
    const confirmation = cancelling ? await confirmBooking(b) : null;
    if (cancelling && !confirmation) return;
    const paid = String(f.get("payment"));
    const start = String(f.get("start_local") || "");
    await mutation(form, async () => {
      if (start && start.slice(0, 10) !== String(f.get("visit_date")))
        throw new Error("Agreed start must be on the visit date.");
      if (!String(f.get("visit_time")).trim())
        throw new Error("Enter a time or arrival window.");
      const identity = bookingEditIdentity(
        String(f.get("visit_date")),
        String(f.get("admin_service_id") || ""),
        ROSTER_SERVICES,
      );
      await updateBooking(b.id, {
        ...identity,
        status,
        crew_lead_id: String(f.get("crew_lead_id")) || null,
        ...(b.team_id && String(f.get("visit_date")) !== b.visit_date ? { team_id: null } : {}),
        visit_time: String(f.get("visit_time")).trim() === "Evening (old)" ? "Evening" : String(f.get("visit_time")).trim(),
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
      if (confirmation)
        return notifyCancellation(b.id, confirmation.notifyCustomer);
    });
  };
  if ($("cancel"))
    $("cancel").onclick = async () => {
      const confirmation = await confirmBooking(b);
      if (confirmation)
        await mutation(form, async () => {
          await updateBooking(b.id, { status: "cancelled" });
          return notifyCancellation(b.id, confirmation.notifyCustomer);
        });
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
async function mutation(
  form: HTMLFormElement,
  fn: () => Promise<void | string>,
) {
  form
    .querySelectorAll<HTMLButtonElement>("button")
    .forEach((b) => (b.disabled = true));
  feedback.textContent = "Saving…";
  feedback.className = "";
  try {
    const result = await fn();
    data = await load();
    render();
    feedback.textContent =
      result || (demo ? "Saved in fixture mode only." : "Saved.");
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
    '<div class="filters"><label>Search customers<input id="search" type="search" placeholder="Name, phone, email or address"/></label></div><p id="result-count" role="status" class="muted"></p><div id="results" class="stack"></div>';
  const filter = () => {
    const q = ($("search") as HTMLInputElement).value.trim();
    const matches = searchItems(customerSearchItems(data),q.length>=2?q:"");
    const rows = customerRows(data).filter(c=>matches.some(m=>m.id===c.phone));
    $("result-count").textContent = `${plural(rows.length, 'customer')}`;
    $("results").innerHTML = rows.length
      ? rows
          .map(
            (c) =>
              `<article class="panel customer-row"><div><h2>${link(customerPath(c.phone), esc(c.name || c.phone))}</h2><p>${phoneControl(c.phone,c.name)} · ${esc(c.email)}</p></div><div>${(data.details.find((d) => d.phone === c.phone)?.tags || []).map((t) => `<span class="chip">${esc(t)}</span>`).join(" ")}<p class="muted">${plural(history(data, c.phone, c.id).length, 'request')}</p></div></article>`,
          )
          .join("")
      : '<p class="empty">No customers match.</p>';
  };
  attachSmartSearch($("search") as HTMLInputElement,{label:"Customers",items:()=>customerSearchItems(data),onQuery:filter,onSelect:item=>location.assign(adminHref(item.href!)),onSeeAll:()=>$("results").scrollIntoView({block:"start"})});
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
    addresses = [...new Set(rows.map((b) => formatAddress(b)).filter(Boolean))];
  content.innerHTML = `<div class="section-head"><p>${link("/admin/customers", "← Customers")}</p>${link(`/admin/bookings/new?customer=${encodeURIComponent(p)}`, `${icon("plus")}New booking`, "button new-booking")}</div><div class="split"><div class="stack"><section class="panel"><h2>${esc(c.name || p)}</h2><p>${phoneControl(p,c.name)}<br/>${c.email ? `<a href="mailto:${esc(encodeURIComponent(c.email))}">${esc(c.email)}</a>` : "<span class=muted>No email provided</span>"}<br/>${esc(c.company)}</p><div class="money-row"><span>Total spent · paid, non-cancelled jobs</span><strong>${money(rows.filter((b) => b.kind === "booking" && b.is_paid === true && b.status !== "cancelled").reduce((n, b) => n + b.total, 0))}</strong></div>${!c.id ? '<p class="muted">Booking contact. No saved My LIVO account.</p>' : ""}</section><section class="panel"><h2>Saved addresses</h2>${places.length ? places.map((a) => `<h3>${esc(a.label)}</h3><p>${esc(a.address)}<br/><small>${esc(a.access_notes)}</small></p>`).join("") : '<p class="muted">No saved addresses.</p>'}<h3>Addresses from requests</h3>${addresses.map((a) => `<p>${esc(a)}</p>`).join("") || "<p>None.</p>"}</section></div><section class="panel"><h2>Customer notes & tags</h2><form id="customer-form"><label class="field">Internal notes<textarea name="notes" maxlength="10000">${esc(detail?.notes)}</textarea></label><fieldset><legend>Tags</legend><div class="checkboxes">${TAGS.map((t) => `<label><input type="checkbox" name="tags" value="${t}" ${detail?.tags.includes(t) ? "checked" : ""}/>${t}</label>`).join("")}</div></fieldset><div class="actions"><button class="primary">Save customer details</button></div></form></section></div><div class="section-head"><h2>Bookings</h2></div>${customerBookings(rows.filter((b) => b.kind === "booking"))}${rows.some((b) => b.kind === "quote") ? `<div class="section-head"><h2>Quote requests</h2></div>${jobs(rows.filter((b) => b.kind === "quote"))}` : ""}`;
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
async function renderSearchResults(){
 content.innerHTML='<label class="field">Search all admin<input id="all-search" type="search"/></label><p id="all-search-count" role="status"></p><div id="all-search-results"></div>';
 const input=$("all-search") as HTMLInputElement;input.value=new URLSearchParams(location.search).get("q")||"";
 const items=await globalSearchItems(data);
 const show=()=>{const query=input.value.trim(),matches=query.length>=2?searchItems(items,query):[];$("all-search-count").textContent=query.length>=2?`${plural(matches.length, 'result')}`:"Type at least 2 characters.";$("all-search-results").replaceChildren();
  for(const group of ["Customers","Bookings","People","Archived bookings"]){const groupItems=matches.filter(item=>(item.archived?"Archived bookings":item.group)===group);if(!groupItems.length)continue;const section=document.createElement("section");section.className="panel search-results-group";const title=document.createElement("h2");title.textContent=group;section.append(title);for(const item of groupItems){const link=document.createElement("a");link.className="smart-result-link"+(item.archived?" smart-archived":"");link.href=adminHref(item.href!);const label=document.createElement("div");appendHighlight(label,item.label,query);const detail=document.createElement("small");appendHighlight(detail,searchDetail(item,query),query);link.append(label,detail);section.append(link);}$("all-search-results").append(section);}
 };
 attachSmartSearch(input,{label:"All admin",items:()=>items,grouped:true,onQuery:show,onSelect:item=>location.assign(adminHref(item.href!)),onSeeAll:show});show();
}
function attachTopSearch(){
 const input=$("admin-top-search") as HTMLInputElement,button=$("open-admin-search") as HTMLButtonElement;
 input.disabled=false;button.disabled=false;
 attachSmartSearch(input,{label:"All admin",items:()=>globalSearchItems(data),grouped:true,onSelect:item=>location.assign(adminHref(item.href!)),onSeeAll:query=>location.assign(adminHref('/admin/search?q='+encodeURIComponent(query)))});
 button.onclick=()=>{const expanded=button.getAttribute("aria-expanded")!=="true";button.setAttribute("aria-expanded",String(expanded));document.querySelector(".admin-header")!.classList.toggle("search-open",expanded);if(expanded)input.focus();};
 document.addEventListener("keydown",event=>{if(document.querySelector("dialog[open]")||event.key!=="/"||event.ctrlKey||event.metaKey||event.altKey||event.target instanceof Element&&event.target.closest("input,textarea,select,[contenteditable=true]"))return;event.preventDefault();document.querySelector(".admin-header")!.classList.add("search-open");button.setAttribute("aria-expanded","true");input.focus();});
}
function render() {
  (
    ({
      today,
      messages: () => { void renderMessages(); },
      search: () => {void renderSearchResults();},
      schedule: () => { void renderSchedule(); },
      people: () => { void renderPeople(); },
      team: () => { void renderPeople(); },
      "team-up": () => { void renderTeamUp(); },
      bookings: bookingList,
      "booking-detail": bookingDetail,
      "booking-new": () =>
        renderNewBooking(data, { escape: esc, link, fromVancouver }),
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
      location.replace(
        adminReturnPath(new URLSearchParams(location.search).get("next")),
      );
      return;
    }
    location.replace("/");
    return;
  }
  content.innerHTML = `<section class="panel login"><h2>Admin sign in</h2><p class="muted">Use your LIVO admin email and password.</p><form id="login-form"><label class="field">Email<input name="email" type="email" autocomplete="username" required/></label><label class="field">Password<input name="password" type="password" autocomplete="current-password" required/></label><label class="login-remember"><input type="checkbox" name="remember" checked/>Keep me signed in</label><button class="primary" type="submit">Sign in</button></form><p><a href="/admin/login?recovery=1">Forgot password?</a></p>${!["livoland.com", "www.livoland.com"].includes(location.hostname) ? '<p class="login-note"><a href="/admin?demo=1">Explore example data →</a><br/>Fixture mode makes no Supabase requests.</p>' : ""}</section>`;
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
      keepSignedIn(f.get("remember") === "on");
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
      location.assign(
        adminReturnPath(new URLSearchParams(location.search).get("next")),
      );
    } catch (error) {
      feedback.textContent = (error as Error).message;
      feedback.className = "error";
      button.disabled = false;
    }
  };
}
async function boot() {
  $("preview-tag").hidden = !/^deploy-preview-\d+--[a-z0-9-]+\.netlify\.app$/i.test(location.hostname);
  $("date-label").textContent = new Intl.DateTimeFormat("en-CA", {
    timeZone: "America/Vancouver",
    weekday: "long",
    month: "long",
    day: "numeric",
    year: "numeric",
  }).format(new Date());
  if (page === "today") {
    const hour = Math.floor(localParts().minutes / 60);
    const greeting =
      hour < 12
        ? "Good morning"
        : hour < 17
          ? "Good afternoon"
          : "Good evening";
    $("page-heading").textContent = greeting + ", Ali";
    if (matchMedia("(max-width: 900px)").matches)
      $("date-label").textContent =
        new Intl.DateTimeFormat("en-CA", {
          timeZone: "America/Vancouver",
          weekday: "short",
          month: "short",
          day: "numeric",
        }).format(new Date()) +
        " · " +
        greeting +
        ", Ali";
  }
  document
    .querySelector("[data-signout]")
    ?.addEventListener("click", () => $("logout").click());
  if (page === "reset" || (page === "login" && new URLSearchParams(location.search).has("recovery"))) {
    if (page === "reset") window.addEventListener("hashchange", () => {
      if (location.hash) void passwordRecovery(true, content, feedback);
    });
    await passwordRecovery(page === "reset", content, feedback);
    return;
  }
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
  }
  $("logout").hidden = false;
  $("logout").onclick = async () => {
    if (loggingOut) return;
    loggingOut = true;
    if (!demo) {
      const { error } = await db.auth.signOut({ scope: "local" });
      if (error) {
        loggingOut = false;
        feedback.textContent = "Could not log out. Please try again.";
        feedback.className = "error";
        return;
      }
    }
    clearInterval(timer);
    content.hidden = true;
    location.assign("/admin/login");
  };
  if (!demo)
    db.auth.onAuthStateChange((event, session) => {
      if (
        !loggingOut &&
        (event === "SIGNED_OUT" || (session && !isAdmin(session.user)))
      ) {
        content.hidden = true;
        clearInterval(timer);
        location.replace(
          event === "SIGNED_OUT"
            ? adminLoginPath(location.pathname + location.search)
            : "/",
        );
      }
    });
  data = await load();
  if(page==='today'){try{setPhotoRoster(await loadRoster());}catch{feedback.textContent="Team photos could not be loaded.";}}
  attachTopSearch();
  render();
  feedback.textContent = "";
  content.hidden = false;
  if (page === "today")
    timer = setInterval(() => {
      if(Date.now()-photosRefreshedAt>12*60000){photosRefreshedAt=Date.now();void loadRoster().then(state=>{setPhotoRoster(state);today();}).catch(()=>{});}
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
