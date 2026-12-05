import "../../styles/messages.css";
import { livoConfirm } from "../livo-confirm";
import { attachSmartSearch } from "./smart-search";
import { type SearchItem, searchItems } from "./search-model";
import { adminHref, demo, load } from "./data";
import { loadRoster } from "./roster-data";
import { textAction, textLogs } from "./messages-data";
import { plural } from "./plural";
import { type Booking, customerRows, type Data } from "./model";
import { type Roster } from "./roster-model";
import {
  crewJobText,
  crewRecipients,
  customerQuietHours,
  customerText,
  sessionJobs,
  TEXT_MAX,
  type TextMessage,
  textPhone,
  type TextRecipient,
} from "./message-model";
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]!),
  );
const stamp = (date: string) =>
  new Date(date).toLocaleString("en-CA", {
    timeZone: "America/Vancouver",
    dateStyle: "medium",
    timeStyle: "short",
  });
const typeLabel = (type: string) =>
  type === "crew" ? "Crew" : type === "customer" ? "Customer" : "Other";
const statusLabel = (status: string) =>
  status === "sent" ? "Sent" : status === "failed" ? "Failed" : "Sending";
function panel(title: string, body: string) {
  const previous = document.activeElement instanceof HTMLElement
    ? document.activeElement
    : null;
  const el = document.createElement("dialog"),
    id = "message-panel-" + crypto.randomUUID();
  el.className = "phase2-dialog messages-dialog";
  el.setAttribute("aria-labelledby", id);
  el.innerHTML = `<div class="section-head"><h2 id="${id}">${
    esc(title)
  }</h2><button type="button" data-close aria-label="Close message panel">Close</button></div>${body}<p class="message-status" role="status" aria-live="polite"></p>`;
  document.body.append(el);
  el.querySelector<HTMLButtonElement>("[data-close]")!.onclick = () =>
    el.close();
  el.addEventListener("close", () => {
    el.remove();
    if (previous?.isConnected) previous.focus({ preventScroll: true });
  }, { once: true });
  el.showModal();
  return el;
}
type Composer = {
  title: string;
  recipients?: TextRecipient[];
  body?: string;
  skipped?: string[];
  booking?: Booking;
  customer?: boolean;
};
async function contactItems(data: Data, roster: Roster) {
  const items: SearchItem[] = [];
  for (
    const c of customerRows({
      ...data,
      bookings: data.bookings.map((b) => ({ ...b, archived_at: null })),
    })
  ) {
    items.push({
      id: "customer:" + c.phone,
      label: c.name || c.phone,
      detail: c.phone,
      group: "Customers",
      fields: [c.phone, c.email],
      ...({
        recipient: {
          name: c.name || c.phone,
          phone: c.phone,
          type: "customer",
          customer_id: c.id || undefined,
        },
      } as any),
    });
  }
  for (const p of roster.people.filter((p) => p.status !== "applicant")) {
    items.push({
      id: "crew:" + p.id,
      label: p.name,
      detail: p.phone || "No phone",
      group: "Crew",
      fields: [p.phone],
      ...({
        recipient: {
          name: p.name,
          phone: p.phone,
          type: "crew",
          person_id: p.id,
        },
      } as any),
    });
  }
  return items;
}
export async function openTextComposer(options: Composer) {
  let recipients = options.recipients || [],
    requestId = crypto.randomUUID(),
    submitted = false;
  const free = !options.recipients;
  const el = panel(
    options.title,
    `<form id="text-compose" novalidate>${
      free
        ? '<section class="message-section"><h3>Recipient</h3><label class="field">Find a customer or crew member<input type="search" name="recipient_search" placeholder="Name or phone"/></label><div class="message-field-row"><label class="field">Phone<input name="phone" type="tel" autocomplete="tel" placeholder="604 555 0123" required/></label><label class="field">Recipient type<select name="type" aria-label="Recipient type"><option value="customer">Customer</option><option value="crew">Crew</option></select></label></div><p class="muted">Or type a Canadian/US phone number directly.</p></section>'
        : `<section class="message-section"><h3>To · ${
          plural(recipients.length, "recipient")
        }</h3><ul class="message-recipients">${
          recipients.map((r) =>
            `<li><strong>${esc(r.name)}</strong><span>${
              esc(r.phone)
            }</span></li>`
          ).join("") || "<li>No crew phone numbers available.</li>"
        }</ul></section>`
    }${
      options.skipped?.length
        ? `<div class="message-warning"><strong>Not receiving this text</strong><ul>${
          options.skipped.map((s) => `<li>${esc(s)}</li>`).join("")
        }</ul></div>`
        : ""
    }${
      options.customer
        ? '<label class="field">Template<select name="template" aria-label="Template"><option value="reminder">Reminder for tomorrow</option><option value="on_the_way">Crew is on the way</option><option value="running_late">Running late</option><option value="custom">Custom</option></select></label>'
        : ""
    }<label class="field">Message<textarea name="body" rows="7" maxlength="1600" required aria-describedby="text-length"></textarea></label><p id="text-length" class="muted"></p><p class="message-warning" data-quiet hidden>It is between 9pm and 8am in Vancouver. Please consider sending this customer text after 8am.</p><div class="actions"><button type="submit" class="primary" ${
      !free && !recipients.length ? "disabled" : ""
    }>Preview text</button></div></form><section data-text-preview hidden><h3>Preview</h3><div data-preview-to></div><p class="message-body" data-preview-body></p><p class="muted">One text per phone number. Long messages may use several SMS segments.</p><div class="actions"><button type="button" data-edit>Edit text</button><button type="button" class="primary" data-send>Send</button></div></section>`,
  );
  const form = el.querySelector<HTMLFormElement>("form")!,
    textarea = form.elements.namedItem("body") as HTMLTextAreaElement,
    status = el.querySelector<HTMLElement>(".message-status")!,
    preview = el.querySelector<HTMLElement>("[data-text-preview]")!;
  textarea.value = options.body || "";
  const template = () =>
    options.customer
      ? (form.elements.namedItem("template") as HTMLSelectElement).value
      : free
      ? "custom"
      : "crew_job";
  const refresh = () => {
    el.querySelector("#text-length")!.textContent =
      `${textarea.value.length} / ${TEXT_MAX} characters`;
    el.querySelector<HTMLElement>("[data-quiet]")!.hidden =
      !(customerQuietHours() &&
        (free
          ? (form.elements.namedItem("type") as HTMLSelectElement).value ===
            "customer"
          : recipients.some((r) => r.type === "customer")));
    status.textContent = "";
  };
  form.addEventListener("input", refresh);
  form.addEventListener("change", refresh);
  refresh();
  if (options.customer && options.booking) {
    (form.elements.namedItem("template") as HTMLSelectElement).onchange =
      () => {
        textarea.value = customerText(options.booking!, template());
        refresh();
      };
  }
  if (free) {
    const search = form.elements.namedItem(
        "recipient_search",
      ) as HTMLInputElement,
      phone = form.elements.namedItem("phone") as HTMLInputElement,
      type = form.elements.namedItem("type") as HTMLSelectElement;
    let selected: TextRecipient | undefined;
    phone.oninput = () => {
      selected = undefined;
    };
    type.onchange = () => {
      selected = undefined;
      refresh();
    };
    // Bind all form actions now; contact loading must never allow a native GET submit.
    void (async () => {
      try {
        const [data, roster] = await Promise.all([load(), loadRoster()]);
        if (!el.isConnected) return;
        const items = await contactItems(data, roster);
        const suggestions = attachSmartSearch(search, {
          label: "Customer or crew",
          grouped: true,
          items: () => items,
          onSelect: (item) => {
            selected = (item as any).recipient;
            search.value = item.label;
            phone.value = selected!.phone;
            type.value = selected!.type;
            refresh();
          },
          onSeeAll: () => {
            status.textContent =
              "Keep typing to narrow the contacts, or enter the phone number below.";
          },
        });
        if (search.value.trim().length >= 2) suggestions.refresh();
      } catch {
        if (!el.isConnected || form.hidden) return;
        status.textContent =
          "Contacts could not load. You can still type a phone number.";
      }
    })();
    form.addEventListener("submit", () => {
      const normalized = textPhone(phone.value);
      recipients = normalized
        ? [{
          ...selected,
          name: selected?.name || search.value.trim() || normalized,
          phone: normalized,
          type: type.value as "crew" | "customer",
        }]
        : [];
    });
  }
  form.onsubmit = (event) => {
    event.preventDefault();
    // Event listeners above resolve a manually entered or selected contact first.
    if (!recipients.length) {
      status.textContent = free
        ? "Enter a valid 10-digit Canadian/US phone number."
        : "No valid crew phone numbers. Add a phone in People or assign a crew first.";
      return;
    }
    if (!textarea.value.trim() || textarea.value.length > TEXT_MAX) {
      status.textContent = "Write a message of 1 to 1,600 characters.";
      textarea.focus();
      return;
    }
    if (recipients.length > 30) {
      status.textContent = "Choose no more than 30 recipients.";
      return;
    }
    el.querySelector("[data-preview-to]")!.textContent = "To: " +
      recipients.map((r) => r.name + " · " + r.phone).join("; ");
    el.querySelector("[data-preview-body]")!.textContent = textarea.value
      .trim();
    form.hidden = true;
    preview.hidden = false;
    el.querySelector<HTMLButtonElement>("[data-send]")!.focus();
  };
  el.querySelector<HTMLButtonElement>("[data-edit]")!.onclick = () => {
    if (submitted) return;
    preview.hidden = true;
    form.hidden = false;
    textarea.focus();
  };
  const send = el.querySelector<HTMLButtonElement>("[data-send]")!;
  send.onclick = async () => {
    if (submitted) return;
    send.disabled = true;
    const quiet = customerQuietHours() &&
      recipients.some((r) => r.type === "customer");
    if (
      !await livoConfirm({
        title: demo ? "Simulate these texts?" : "Send these texts?",
        message: `${plural(recipients.length, "text")} will be ${
          demo ? "simulated" : "sent"
        }. ${
          quiet
            ? "It is between 9pm and 8am Vancouver time. Send to the customer now?"
            : "Please check the recipients and message before sending."
        }`,
        action: demo ? "Simulate send" : "Send texts",
      })
    ) {
      send.disabled = false;
      return;
    }
    status.textContent = demo ? "Simulating…" : "Sending…";
    try {
      const result = await textAction({
        action: "send",
        request_id: requestId,
        recipients,
        body: textarea.value.trim(),
        template: template(),
        quiet_hours_confirmed: quiet,
      });
      submitted = true;
      const rows = result.messages as TextMessage[],
        sent = rows.filter((r) => r.status === "sent").length,
        failed = rows.filter((r) => r.status === "failed").length,
        pending = rows.filter((r) => r.status === "pending").length;
      status.textContent = `${demo ? "Simulated only. " : ""}${
        plural(sent, "text")
      } sent${failed ? " · " + plural(failed, "text") + " failed" : ""}${
        pending
          ? " · " + plural(pending, "text") +
            " still processing; check Messages before trying again."
          : ""
      }`;
      const details = document.createElement("div");
      details.className = "message-send-results";
      for (const row of rows) {
        const p = document.createElement("p");
        p.textContent = (row.recipient_name || row.phone) + ": " +
          statusLabel(row.status) + (row.error ? " — " + row.error : "");
        details.append(p);
      }
      status.after(details);
      el.querySelector<HTMLButtonElement>("[data-edit]")!.disabled = true;
      send.textContent = "Finished";
      document.dispatchEvent(new Event("livo:text-sent"));
    } catch (error) {
      status.textContent = (error as Error).message +
        " Your message is kept here. Retry uses the same request ID to prevent duplicate sends.";
      send.disabled = false;
    }
  };
  return el;
}
export async function textCrewForJobs(
  jobs: Booking[],
  state?: Roster,
  data?: Data,
) {
  try {
    const roster = state || await loadRoster(), all = data || await load();
    if (!jobs.length) throw new Error("There are no jobs in this session.");
    if (jobs.length > 1) {
      const choose = panel(
        "Choose a job to text its crew",
        `<p>Each crew receives only its own job details.</p><div class="stack">${
          jobs.map((b) =>
            `<button type="button" data-text-choice="${esc(b.id)}">${
              esc(b.customer_name)
            } · ${esc(b.visit_date)} · ${esc(b.visit_time)}</button>`
          ).join("")
        }</div>`,
      );
      choose.querySelectorAll<HTMLButtonElement>("[data-text-choice]").forEach(
        (button) =>
          button.onclick = () => {
            choose.close();
            void textCrewForJobs(
              [jobs.find((b) => b.id === button.dataset.textChoice)!],
              roster,
              all,
            );
          },
      );
      return;
    }
    const { recipients, skipped } = crewRecipients(jobs, roster, all);
    await openTextComposer({
      title: "Text crew",
      recipients,
      skipped,
      body: crewJobText(jobs[0]),
    });
  } catch (error) {
    const el = panel("Text crew", "");
    el.querySelector(".message-status")!.textContent = (error as Error).message;
  }
}
export function textCustomer(booking: Booking) {
  const recipient: TextRecipient = {
    name: booking.customer_name,
    phone: booking.customer_phone,
    type: "customer",
    booking_id: booking.id,
  };
  const normalized = textPhone(recipient.phone);
  return openTextComposer({
    title: "Text customer",
    recipients: normalized ? [{ ...recipient, phone: normalized }] : [],
    skipped: normalized ? [] : [booking.customer_name + ": no valid phone"],
    body: customerText(booking, "reminder"),
    booking,
    customer: true,
  });
}
export function attachBookingMessages(b: Booking, data: Data) {
  const form = document.getElementById("booking-form") as HTMLFormElement;
  if (!form) return;
  const saved = JSON.stringify([...new FormData(form)]);
  const checkSaved = () => {
    if (JSON.stringify([...new FormData(form)]) === saved) return true;
    const notice = panel(
      "Save booking changes first",
      "<p>Save or discard the booking edits before previewing a text.</p>",
    );
    return false;
  };
  const section = document.createElement("section");
  section.className = "panel booking-text-actions";
  section.innerHTML =
    '<h2>Messages</h2><p class="muted">Texts use the saved booking details. Save any edits first.</p><div class="actions"><button type="button" data-booking-text-crew>Text crew</button><button type="button" data-booking-text-customer>Text customer</button><a class="button" href="' +
    esc(adminHref("/admin/messages")) + '">View all texts</a></div>';
  form.after(section);
  section.querySelector<HTMLButtonElement>("[data-booking-text-crew]")!
    .onclick = () => {
      if (checkSaved()) void textCrewForJobs([b], undefined, data);
    };
  section.querySelector<HTMLButtonElement>("[data-booking-text-customer]")!
    .onclick = () => {
      if (checkSaved()) void textCustomer(b);
    };
}
function detail(row: TextMessage) {
  const el = panel(
    "Text details",
    `<dl class="message-detail"><dt>To</dt><dd>${
      esc(row.recipient_name || row.phone)
    } · ${esc(row.phone)}</dd><dt>Time (Vancouver)</dt><dd>${
      esc(stamp(row.created_at))
    }</dd><dt>Type</dt><dd>${typeLabel(row.type)}</dd><dt>Status</dt><dd>${
      statusLabel(row.status)
    }${
      row.provider_status ? " · " + esc(row.provider_status) : ""
    }</dd><dt>Source</dt><dd>${
      row.source === "twilio" ? "Twilio history" : "Admin"
    }${
      row.sent_by ? " · Admin " + esc(row.sent_by.slice(0, 8)) : ""
    }</dd><dt>Twilio ID</dt><dd>${
      esc(row.twilio_sid || "Not available")
    }</dd></dl><h3>Message</h3><p class="message-body">${esc(row.body)}</p>${
      row.error
        ? '<div class="message-warning"><strong>Error</strong><p>' +
          esc(row.error) + "</p></div>"
        : ""
    }${
      row.booking_id
        ? '<p><a href="' +
          esc(
            adminHref(
              "/admin/bookings/detail?id=" + encodeURIComponent(row.booking_id),
            ),
          ) + '">Open booking</a></p>'
        : ""
    }`,
  );
  return el;
}
export async function renderMessages() {
  const root = document.getElementById("content")!;
  root.innerHTML =
    '<div class="section-head"><p class="muted">Every text in one place · Vancouver time</p><button class="primary" id="new-text">New message</button></div><section class="panel messages-panel"><div class="messages-toolbar"><label class="field">Search messages<input id="message-search" type="search" placeholder="Name, phone, message or date"/></label><div class="segmented" aria-label="Filter messages">' +
    [["all", "All"], ["crew", "Crew"], ["customer", "Customers"], [
      "failed",
      "Failed",
    ]].map(([key, name]) =>
      `<button type="button" data-text-filter="${key}" aria-pressed="${
        key === "all"
      }">${name}</button>`
    ).join("") +
    '</div></div><div class="section-head"><p id="message-count" role="status"></p><div class="actions"><button id="refresh-texts">Refresh</button><button id="earlier-texts" hidden>Load earlier Twilio texts</button></div></div><p class="muted">Sent means accepted by Twilio, not confirmed delivery. Search covers imported texts; load earlier history to include older automatic texts.</p><p id="history-status" role="status"></p><div id="message-list"></div></section>';
  let rows: TextMessage[] = [],
    filter = "all",
    query = "",
    cursor: string | null = null,
    working = false;
  const historyStatus = root.querySelector<HTMLElement>("#history-status")!,
    input = root.querySelector<HTMLInputElement>("#message-search")!;
  const items = (): SearchItem[] =>
    rows.filter((r) =>
      filter === "all" ||
      (filter === "failed" ? r.status === "failed" : r.type === filter)
    ).map((r) => ({
      id: r.id,
      label: r.recipient_name || r.phone,
      detail: r.body,
      fields: [
        r.phone,
        r.created_at,
        stamp(r.created_at),
        r.type,
        r.status,
        r.booking_id || "",
        r.error || "",
      ],
    }));
  const show = () => {
    const matches = searchItems(items(), query.length >= 2 ? query : ""),
      found = rows.filter((r) => matches.some((m) => m.id === r.id));
    root.querySelector("#message-count")!.textContent = plural(
      found.length,
      "text",
    );
    root.querySelector("#message-list")!.innerHTML = found.length
      ? '<div class="message-list-head" aria-hidden="true"><span>Date / time</span><span>To</span><span>Type</span><span>Preview</span><span>Status</span></div>' +
        found.map((r) =>
          `<button type="button" class="message-row" data-text-id="${
            esc(r.id)
          }"><time datetime="${esc(r.created_at)}">${
            esc(stamp(r.created_at))
          }</time><span><strong>${
            esc(r.recipient_name || r.phone)
          }</strong><small>${esc(r.phone)}</small></span><span>${
            typeLabel(r.type)
          }</span><span class="message-snippet">${
            esc(r.body)
          }</span><span class="message-badge message-${r.status}">${
            statusLabel(r.status)
          }</span></button>`
        ).join("")
      : '<p class="empty">' +
        (query ? "No texts match your search." : "No texts here yet.") + "</p>";
    root.querySelectorAll<HTMLButtonElement>("[data-text-id]").forEach(
      (button) =>
        button.onclick = () =>
          detail(rows.find((r) => r.id === button.dataset.textId)!),
    );
  };
  const refresh = async (earlier = false) => {
    if (working) return;
    working = true;
    root.querySelectorAll<HTMLButtonElement>("#refresh-texts,#earlier-texts")
      .forEach((b) => b.disabled = true);
    try {
      rows = await textLogs();
      show();
      historyStatus.textContent = "Refreshing Twilio history…";
      try {
        const history = await textAction({
          action: "history",
          cursor: earlier ? cursor : null,
        });
        cursor = history.next_cursor;
        root.querySelector<HTMLButtonElement>("#earlier-texts")!.hidden =
          !cursor;
        historyStatus.textContent = demo
          ? "Example data only. No texts are sent."
          : `${plural(history.imported, "text")} refreshed from Twilio.${
            history.skipped
              ? " " + plural(history.skipped, "text") +
                " with unsupported destination numbers could not be imported."
              : ""
          }`;
        rows = await textLogs();
        show();
      } catch (error) {
        historyStatus.textContent = (error as Error).message +
          " Saved texts are still shown.";
      }
    } catch (error) {
      historyStatus.textContent = (error as Error).message;
    } finally {
      working = false;
      root.querySelectorAll<HTMLButtonElement>("#refresh-texts,#earlier-texts")
        .forEach((b) => b.disabled = false);
    }
  };
  root.querySelector<HTMLButtonElement>("#new-text")!.onclick = () =>
    void openTextComposer({ title: "New message" });
  root.querySelector<HTMLButtonElement>("#refresh-texts")!.onclick = () =>
    void refresh();
  root.querySelector<HTMLButtonElement>("#earlier-texts")!.onclick = () =>
    void refresh(true);
  root.querySelectorAll<HTMLButtonElement>("[data-text-filter]").forEach(
    (button) =>
      button.onclick = () => {
        filter = button.dataset.textFilter!;
        root.querySelectorAll("[data-text-filter]").forEach((b) =>
          b.setAttribute("aria-pressed", String(b === button))
        );
        show();
      },
  );
  attachSmartSearch(input, {
    label: "Messages",
    items,
    onQuery: (value) => {
      query = value;
      show();
    },
    onSelect: (item) => detail(rows.find((r) => r.id === item.id)!),
    onSeeAll: () =>
      root.querySelector("#message-list")!.scrollIntoView({ block: "start" }),
  });
  document.addEventListener("livo:text-sent", () => {
    if (root.isConnected) {
      void textLogs().then((data) => {
        rows = data;
        show();
      });
    }
  }, { signal: undefined });
  await refresh();
}
export function bindJobTexts(
  root: HTMLElement,
  jobs: Booking[],
  roster: Roster,
  data: Data,
) {
  root.querySelectorAll<HTMLButtonElement>("[data-text-job]").forEach(
    (button) =>
      button.onclick = (event) => {
        event.stopPropagation();
        const b = jobs.find((j) => j.id === button.dataset.textJob);
        if (b) void textCrewForJobs([b], roster, data);
      },
  );
  root.querySelectorAll<HTMLButtonElement>("[data-text-session]").forEach(
    (button) =>
      button.onclick = (event) => {
        event.stopPropagation();
        void textCrewForJobs(
          sessionJobs(
            jobs,
            button.dataset.textDate!,
            button.dataset.textSession!,
            button.dataset.textTeam || undefined,
          ),
          roster,
          data,
        );
      },
  );
}
export const jobTextButton = (b: Booking) =>
  `<button type="button" class="text-action job-text-button" data-text-job="${
    esc(b.id)
  }">Text crew<span class="sr-only"> for ${
    esc(b.customer_name)
  }</span></button>`;
export const sessionTextButton = (
  date: string,
  session: string,
  team?: string,
) =>
  `<button type="button" class="text-action session-text-button" data-text-date="${date}" data-text-session="${session}" ${
    team ? 'data-text-team="' + esc(team) + '"' : ""
  }>Text crew<span class="sr-only"> for ${session} ${date}</span></button>`;
