import { crewText, demo, updateBooking } from "./data";
import { type Booking, formatAddress, bookingServiceName, type Data } from "./model";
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
          }, ${b.visit_date}, ${b.visit_time}. ${formatAddress(b)}. Customer: ${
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
