import {
  adminHref,
  blockSchedule,
  crewText,
  demo,
  load,
  loadSchedule,
  saveSlotRules,
  saveSlotSetting,
  saveStaff,
  updateBooking,
} from "./data";
import {
  type Booking,
  bookingServiceName,
  type Data,
  localParts,
  phone,
} from "./model";
import {
  addDays,
  type BlockPeriod,
  slotState,
  weekStart,
  WINDOWS,
} from "./schedule-model";
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const content = () => document.getElementById("content")!;
const feedback = () => document.getElementById("feedback")!;
function report(error: unknown) {
  feedback().textContent = (error as Error).message;
  feedback().className = "error";
}
function dialog(title: string, body: string) {
  const el = document.createElement("dialog");
  el.className = "phase2-dialog";
  el.innerHTML = `<div class="section-head"><h2>${
    esc(title)
  }</h2><button type="button" data-close aria-label="Close panel">Close</button></div>${body}<p role="status" class="dialog-status"></p>`;
  document.body.append(el);
  el.querySelector("[data-close]")!.addEventListener("click", () => el.close());
  el.addEventListener("close", () => el.remove());
  el.showModal();
  return el;
}
async function busy(form: HTMLFormElement, action: () => Promise<void>) {
  const buttons = [...form.querySelectorAll<HTMLButtonElement>("button")];
  buttons.forEach((b) => b.disabled = true);
  const status = form.closest("dialog")?.querySelector(".dialog-status") ||
    feedback();
  status.textContent = "Saving…";
  try {
    await action();
    status.textContent = demo ? "Saved in fixture mode only." : "Saved.";
  } catch (e) {
    status.textContent = (e as Error).message;
  } finally {
    buttons.forEach((b) => b.disabled = false);
  }
}
let selectedDay = localParts().date;
let scheduleData: Data | undefined;
matchMedia("(max-width: 760px)").addEventListener("change", () => {
  if (document.body.dataset.page === "schedule" && scheduleData) {
    void renderSchedule(scheduleData);
  }
});
export async function renderSchedule(data: Data) {
  scheduleData = data;
  try {
    const state = await loadSchedule();
    const mobile = matchMedia("(max-width: 760px)").matches;
    const first = mobile ? selectedDay : weekStart(selectedDay);
    const dates = Array.from(
      { length: mobile ? 1 : 7 },
      (_, i) => addDays(first, i),
    );
    const nice = (date: string) =>
      new Date(date + "T12:00:00Z").toLocaleDateString("en-CA", {
        weekday: "short",
        month: "short",
        day: "numeric",
        timeZone: "UTC",
      });
    content().innerHTML =
      `<section class="panel schedule-teams"><form id="teams-available-form"><label class="field">Teams available<input name="teams_available" type="number" min="0" max="100" step="1" required value="${state.settings.teams_available}"/></label><button class="primary">Save teams</button></form><p class="muted">Jobs per time window. Dated window overrides and blocks stay in place.</p></section><div class="section-head schedule-toolbar"><h2>${
        esc(nice(first))
      }${
        mobile ? "" : " – " + esc(nice(dates[6]))
      }</h2><div class="actions"><button data-shift="-1" aria-label="Previous ${
        mobile ? "day" : "week"
      }">← Previous</button><button data-today>Today</button><button data-shift="1" aria-label="Next ${
        mobile ? "day" : "week"
      }">Next →</button></div></div><p class="muted">Vancouver time · <span class="slot-legend">Green: open · Orange: 1 left · Red: full · Grey: blocked</span></p><div class="schedule-grid" style="--windows:${WINDOWS.length}"><div class="schedule-head"><span>Day</span>${
        WINDOWS.map((w) => `<strong>${esc(w)}</strong>`).join("")
      }</div>${
        dates.map((date) =>
          `<section class="schedule-day"><div class="schedule-day-label"><h3>${
            esc(nice(date))
          }</h3><div class="day-block-actions">${
            ([["morning", "Block morning"], ["afternoon", "Block afternoon"], [
              "day",
              "Block whole day",
            ]] as const).map(([period, label]) =>
              `<button type="button" data-block-period="${period}" data-block-date="${date}" aria-label="${label} for ${
                esc(nice(date))
              }">${label}</button>`
            ).join("")
          }</div></div>${
            WINDOWS.map((w) => {
              const s = slotState(
                date,
                w,
                data.bookings,
                state.rules,
                state.settings,
              );
              return `<button class="slot-cell slot-${s.color}" data-slot="${
                esc(w)
              }" data-day="${date}" aria-label="${esc(nice(date))}, ${
                esc(w)
              }, ${s.jobs.length} of ${s.capacity} booked${
                s.rule?.blocked ? ", blocked" : ""
              }"><span class="slot-window">${
                esc(w)
              }</span><strong>${s.jobs.length} of ${s.capacity} booked</strong><small>${
                s.rule?.blocked ? "Blocked" : s.left ? `${s.left} left` : "Full"
              }</small><span class="slot-jobs">${
                s.jobs.map((b) =>
                  `<span class="slot-job">${esc(bookingServiceName(b))} · ${
                    esc(b.customer_name.trim().split(/\s+/)[0])
                  }</span>`
                ).join("")
              }</span></button>`;
            }).join("")
          }</section>`
        ).join("")
      }</div>`;
    content().querySelectorAll<HTMLButtonElement>("[data-shift]").forEach((b) =>
      b.onclick = () => {
        selectedDay = addDays(
          selectedDay,
          Number(b.dataset.shift) * (mobile ? 1 : 7),
        );
        void renderSchedule(data);
      }
    );
    content().querySelector<HTMLButtonElement>("[data-today]")!.onclick =
      () => {
        selectedDay = localParts().date;
        void renderSchedule(data);
      };
    let touch: { x: number; y: number } | null = null;
    const grid = content().querySelector<HTMLElement>(".schedule-grid")!;
    grid.ontouchstart = (e) => {
      touch = {
        x: e.changedTouches[0].clientX,
        y: e.changedTouches[0].clientY,
      };
    };
    grid.ontouchend = (e) => {
      if (!mobile || !touch) return;
      const dx = e.changedTouches[0].clientX - touch.x,
        dy = e.changedTouches[0].clientY - touch.y;
      if (Math.abs(dx) > 70 && Math.abs(dx) > Math.abs(dy) * 1.5) {
        selectedDay = addDays(selectedDay, dx < 0 ? 1 : -1);
        void renderSchedule(data);
      }
      touch = null;
    };
    content().querySelectorAll<HTMLButtonElement>("[data-slot]").forEach(
      (button) =>
        button.onclick = () => {
          const date = button.dataset.day!,
            window = button.dataset.slot!,
            s = slotState(
              date,
              window,
              data.bookings,
              state.rules,
              state.settings,
            );
          const panel = dialog(
            `${nice(date)} · ${window}`,
            `<div class="stack">${
              s.jobs.length
                ? s.jobs.map((b) =>
                  `<a class="slot-job" href="${
                    esc(
                      adminHref(
                        "/admin/bookings/detail?id=" + encodeURIComponent(b.id),
                      ),
                    )
                  }">${esc(bookingServiceName(b))} · ${
                    esc(b.customer_name)
                  } · Open booking</a>`
                ).join("")
                : "<p>No jobs in this window.</p>"
            }</div><form><label class="field">Capacity override <span class="stepper"><button type="button" data-step="-1" aria-label="Decrease capacity">−</button><input name="capacity" aria-label="Capacity override" type="number" min="0" max="100" step="1" placeholder="Default: ${s.capacity}" value="${
              s.rule?.capacity ?? ""
            }"/><button type="button" data-step="1" aria-label="Increase capacity">+</button></span></label><small>Leave blank to use the window default.</small><label class="check"><input type="checkbox" name="blocked" ${
              s.rule?.blocked ? "checked" : ""
            }/> Block this window</label><label class="field">Internal note<textarea name="note" maxlength="10000">${
              esc(s.rule?.internal_note)
            }</textarea></label><button class="primary">Save window</button></form>`,
          );
          const form = panel.querySelector("form")!,
            capacity = form.elements.namedItem("capacity") as HTMLInputElement;
          form.querySelectorAll<HTMLButtonElement>("[data-step]").forEach((b) =>
            b.onclick = () =>
              capacity.value = String(
                Math.max(
                  0,
                  Math.min(
                    100,
                    Number(capacity.value || s.capacity) +
                      Number(b.dataset.step),
                  ),
                ),
              )
          );
          form.onsubmit = (e) => {
            e.preventDefault();
            void busy(form, async () => {
              await saveSlotRules([{
                date,
                time_window: window,
                capacity: capacity.value === "" ? null : Number(capacity.value),
                blocked:
                  (form.elements.namedItem("blocked") as HTMLInputElement)
                    .checked,
                internal_note:
                  (form.elements.namedItem("note") as HTMLTextAreaElement)
                    .value,
              }]);
              panel.close();
              await renderSchedule(await load());
            });
          };
        },
    );
    content().querySelectorAll<HTMLButtonElement>("[data-block-period]")
      .forEach((button) => {
        button.onclick = async () => {
          const date = button.dataset.blockDate!,
            period = button.dataset.blockPeriod as BlockPeriod;
          const buttons = [
            ...button.closest(".day-block-actions")!.querySelectorAll<
              HTMLButtonElement
            >("button"),
          ];
          buttons.forEach((b) => b.disabled = true);
          feedback().className = "";
          feedback().textContent = "Blocking…";
          try {
            await blockSchedule(date, period);
            await renderSchedule(await load());
            feedback().textContent = `${
              period === "day"
                ? "Whole day"
                : period === "morning"
                ? "Morning"
                : "Afternoon"
            } blocked for ${nice(date)}.${demo ? " Fixture mode only." : ""}`;
          } catch (e) {
            report(e);
          } finally {
            buttons.forEach((b) => b.disabled = false);
          }
        };
      });
    const teams = document.getElementById(
      "teams-available-form",
    ) as HTMLFormElement;
    teams.onsubmit = (e) => {
      e.preventDefault();
      void busy(teams, async () => {
        await saveSlotSetting({
          teams_available: Number(
            (teams.elements.namedItem("teams_available") as HTMLInputElement)
              .value,
          ),
        });
        await renderSchedule(data);
      });
    };
  } catch (e) {
    report(e);
  }
}
export function renderTeam(data: Data) {
  content().innerHTML =
    `<div class="section-head"><h2>Staff</h2><button class="primary" id="add-staff">Add staff</button></div><div class="team-grid">${
      data.staff.map((s) =>
        `<article class="panel"><h3>${esc(s.name)}</h3><p><a href="tel:${
          esc(s.phone)
        }">${esc(s.phone)}</a></p><p>${esc(s.role)} · ${
          s.active ? "Active" : "Inactive"
        }</p><button data-edit-staff="${esc(s.id)}">Edit ${
          esc(s.name)
        }</button></article>`
      ).join("") || "<p>No staff yet. Add your first crew member.</p>"
    }</div>`;
  const edit = (id?: string) => {
    const staff = data.staff.find((s) => s.id === id);
    const panel = dialog(
      staff ? "Edit staff" : "Add staff",
      `<form><label class="field">Name<input name="name" value="${
        esc(staff?.name)
      }" maxlength="120" required/></label><label class="field">Phone<input name="phone" type="tel" value="${
        esc(staff?.phone)
      }" required/></label><label class="field">Role<select name="role">${
        ["manager", "supervisor", "crew"].map((r) =>
          `<option ${staff?.role === r ? "selected" : ""}>${r}</option>`
        ).join("")
      }</select></label><label class="check"><input name="active" type="checkbox" ${
        staff?.active !== false ? "checked" : ""
      }/> Active</label><button class="primary">Save staff</button></form>`,
    );
    const form = panel.querySelector("form")!;
    form.onsubmit = (e) => {
      e.preventDefault();
      void busy(form, async () => {
        const f = new FormData(form),
          normalized = phone(String(f.get("phone")));
        if (!/^\+[1-9]\d{7,14}$/.test(normalized)) {
          throw new Error("Enter a valid phone number with country code.");
        }
        const name = String(f.get("name")).trim();
        if (!name) throw new Error("Enter a name.");
        await saveStaff({
          id: staff?.id || crypto.randomUUID(),
          name,
          phone: normalized,
          role: String(f.get("role")),
          active: f.has("active"),
        });
        panel.close();
        renderTeam(await load());
      });
    };
  };
  document.getElementById("add-staff")!.onclick = () => edit();
  content().querySelectorAll<HTMLButtonElement>("[data-edit-staff]").forEach(
    (b) => b.onclick = () => edit(b.dataset.editStaff),
  );
}
export function attachCrewText(b: Booking, data: Data) {
  const form = document.getElementById("booking-form") as HTMLFormElement;
  const section = document.createElement("section");
  section.className = "crew-text-section";
  section.innerHTML = `<h3>Crew text</h3><p id="crew-last-sent">${
    b.crew_notified_at
      ? "Last sent: " +
        esc(
          new Date(b.crew_notified_at).toLocaleString("en-CA", {
            timeZone: "America/Vancouver",
          }),
        ) + " (Vancouver)"
      : "No crew text sent yet."
  }</p><button type="button" id="text-crew">Text crew</button><p class="muted">Save booking changes before previewing.</p>`;
  form.after(section);
  const button = section.querySelector<HTMLButtonElement>("button")!;
  button.disabled = !b.crew_lead_id || b.status === "cancelled" ||
    b.kind !== "booking";
  button.onclick = async () => {
    button.disabled = true;
    try {
      if (
        (form.elements.namedItem("crew_lead_id") as HTMLSelectElement).value !==
          (b.crew_lead_id || "") ||
        (form.elements.namedItem("visit_date") as HTMLInputElement).value !==
          b.visit_date ||
        (form.elements.namedItem("visit_time") as HTMLInputElement).value !==
          b.visit_time
      ) {
        throw new Error(
          "Save your booking changes before previewing the crew text.",
        );
      }
      const lead = data.staff.find((s) => s.id === b.crew_lead_id);
      if (!lead?.active) {
        throw new Error("Choose an active crew lead and save the booking.");
      }
      const preview = demo
        ? {
          message: `LIVO job: ${
            bookingServiceName(b)
          }, ${b.visit_date}, ${b.visit_time}. ${b.address || ""}. Customer: ${
            b.customer_name.split(/\s+/)[0]
          } ${b.customer_name.trim().split(/\s+/).slice(-1)[0][0]}. Access: ${
            b.access_notes || "None"
          }. Reply OK to confirm.`,
          phone: lead.phone,
          fingerprint: "demo",
        }
        : await crewText({ action: "preview", booking_id: b.id });
      const panel = dialog(
        "Preview crew text",
        `<p>To ${esc(lead.name)} · ${
          esc(preview.phone)
        }</p><p class="sms-preview">${
          esc(preview.message)
        }</p><form><button class="primary">${
          demo ? "Simulate send" : "Send text"
        }</button></form>`,
      );
      const send = panel.querySelector("form")!;
      const requestId = crypto.randomUUID();
      send.onsubmit = (e) => {
        e.preventDefault();
        void busy(send, async () => {
          const sent = demo
            ? { sent_at: new Date().toISOString() }
            : await crewText({
              action: "send",
              booking_id: b.id,
              fingerprint: preview.fingerprint,
              request_id: requestId,
            });
          if (demo) {
            await updateBooking(b.id, { crew_notified_at: sent.sent_at });
          }
          b.crew_notified_at = sent.sent_at;
          section.querySelector("#crew-last-sent")!.textContent =
            (demo ? "Simulated send: " : "Last sent: ") +
            new Date(sent.sent_at).toLocaleString("en-CA", {
              timeZone: "America/Vancouver",
            }) + " (Vancouver)";
          panel.close();
          feedback().textContent = demo
            ? "Simulated only. No text sent."
            : "Crew text sent.";
        });
      };
    } catch (e) {
      report(e);
    } finally {
      button.disabled = false;
    }
  };
}
