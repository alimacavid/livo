import {
  type ApplicationInput,
  validateApplication,
} from "../../supabase/functions/_shared/team-schema";
import { uploadExtension } from "../../supabase/functions/_shared/careers-files";
import { attachEmailShortcuts } from "./admin/email-shortcuts";
const form = document.querySelector<HTMLFormElement>("#careers-form")!;
const status = document.querySelector<HTMLElement>("#careers-status")!,
  submit = form.querySelector<HTMLButtonElement>("[type=submit]")!;
attachEmailShortcuts(
  form.elements.namedItem("email") as HTMLInputElement,
  form.querySelector("[data-email-domains]")!,
  form.querySelector("[data-email-typo]")!,
);
let requestId = crypto.randomUUID(), photoURL = "";
form.querySelector<HTMLInputElement>("[name=photo]")!.onchange = (e) => {
  const file = (e.target as HTMLInputElement).files?.[0],
    preview = form.querySelector<HTMLImageElement>("[data-application-photo]")!;
  if (photoURL) URL.revokeObjectURL(photoURL);
  preview.hidden = true;
  if (file) {
    try {
      uploadExtension(file, "photo");
      photoURL = URL.createObjectURL(file);
      preview.src = photoURL;
      preview.hidden = false;
    } catch (error) {
      status.textContent = (error as Error).message;
    }
  }
};
// Changing a failed submission creates a new idempotency key; an unchanged retry keeps its ID.
form.addEventListener("input", () => {
  requestId = crypto.randomUUID();
});
form.onsubmit = async (event) => {
  event.preventDefault();
  if (!form.reportValidity()) return;
  submit.disabled = true;
  status.textContent = "Sending your application privately…";
  try {
    const fields = new FormData(form);
    const input: ApplicationInput = {
      name: String(fields.get("name") || ""),
      phone: String(fields.get("phone") || ""),
      email: String(fields.get("email") || ""),
      city: String(fields.get("city") || ""),
      skills: fields.getAll("skills").map(String),
      availability: {
        days: fields.getAll("days").map(String),
        sessions: fields.getAll("sessions").map(String),
      },
      has_vehicle: fields.has("has_vehicle"),
      has_drivers_license: fields.has("has_drivers_license"),
      note: String(fields.get("note") || ""),
      consent: fields.has("consent"),
    };
    const normalized = validateApplication(input),
      resume = fields.get("resume") as File,
      photo = fields.get("photo") as File;
    uploadExtension(resume, "resume");
    if (photo?.size) uploadExtension(photo, "photo");
    const body = new FormData();
    body.set("request_id", requestId);
    body.set("application", JSON.stringify(normalized));
    body.set("website", String(fields.get("website") || ""));
    body.set("resume", resume);
    if (photo?.size) body.set("photo", photo);
    const response = await fetch(
      "https://dlzmkkmnmrbvxoazzbpi.supabase.co/functions/v1/careers-apply",
      { method: "POST", body },
    );
    let result: any;
    try {
      result = await response.json();
    } catch {
      throw new Error(
        "Applications are temporarily unavailable. Your answers are kept; please try again later.",
      );
    }
    if (!response.ok || !result.accepted) {
      throw new Error(
        result.error || "Your application could not be sent. Please retry.",
      );
    }
    form.hidden = true;
    const thanks = document.createElement("div");
    thanks.className = "careers-thanks";
    thanks.setAttribute("role", "status");
    const heading = document.createElement("h3");
    heading.textContent = "Thank you for applying.";
    const message = document.createElement("p");
    message.textContent = "We will review your experience and availability." +
      (result.reference ? " Your reference is " + result.reference + "." : "");
    thanks.append(heading, message);
    form.before(thanks);
  } catch (error) {
    status.textContent = (error as Error).message;
  } finally {
    submit.disabled = false;
  }
};
