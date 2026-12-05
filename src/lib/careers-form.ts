import { attachPhotoCrop } from "./photo-crop";
import {
  type ApplicationInput,
  applicationPhone,
  validateApplication,
  WORK_DAYS,
  WORK_SESSIONS,
} from "../../supabase/functions/_shared/team-schema";
import {
  careersDatePlus,
  careersStartMax,
  careersToday,
  validateAvailableFrom,
} from "../../supabase/functions/_shared/careers-start";
import { uploadExtension } from "../../supabase/functions/_shared/careers-files";
import { attachEmailShortcuts } from "./admin/email-shortcuts";
const form = document.querySelector<HTMLFormElement>("#careers-form")!,
  card = document.querySelector<HTMLElement>(".careers-form-card")!,
  status = document.querySelector<HTMLElement>("#careers-status")!,
  next = form.querySelector<HTMLButtonElement>("[data-step-next]")!,
  back = form.querySelector<HTMLButtonElement>("[data-step-back]")!,
  submit = form.querySelector<HTMLButtonElement>("[type=submit]")!,
  steps = [...form.querySelectorAll<HTMLElement>("[data-form-step]")];
// Browsers sometimes consider a control visible even when a sticky header covers it.
function keepFocusedControlVisible() {
  const control = document.activeElement;
  if (!(control instanceof HTMLElement) || !form.contains(control)) return;
  requestAnimationFrame(() => {
    const rect = control.getBoundingClientRect();
    const headerBottom = document.querySelector('header')?.getBoundingClientRect().bottom || 0;
    const viewport = window.visualViewport;
    const top = Math.max(headerBottom, viewport?.offsetTop || 0) + 16;
    const actions = form.querySelector<HTMLElement>('.careers-form-actions')!;
    const sticky = ['sticky', 'fixed'].includes(getComputedStyle(actions).position);
    const bottom = Math.min((viewport?.offsetTop || 0) + (viewport?.height || innerHeight), sticky ? actions.getBoundingClientRect().top : innerHeight) - 16;
    if (rect.top < top) window.scrollBy({top: rect.top - top, behavior: 'instant'});
    else if (rect.bottom > bottom) window.scrollBy({top: rect.bottom - bottom, behavior: 'instant'});
  });
}
form.addEventListener('focusin', keepFocusedControlVisible);
window.visualViewport?.addEventListener('resize', keepFocusedControlVisible);
const selections = {
    skills: new Set<string>(),
    days: new Set<string>(),
    sessions: new Set<string>(),
  },
  answers: {
    has_vehicle: boolean | null;
    has_drivers_license: boolean | null;
  } = { has_vehicle: null, has_drivers_license: null };
let step = 0,
  startChoice = "",
  requestId = crypto.randomUUID(),
  resume: File | undefined;
const changed = () => {
  requestId = crypto.randomUUID();
  if (!submit.disabled) status.textContent = "";
};
const announce = (error: unknown) => {
  status.textContent = error instanceof Error ? error.message : String(error);
  status.scrollIntoView({ block: "nearest" });
};
const date = form.querySelector<HTMLInputElement>("[name=available_from]")!;
function dateBounds() {
  const today = careersToday();
  date.min = today;
  date.max = careersStartMax(today);
  return today;
}
function startDate() {
  const today = dateBounds();
  if (!startChoice) throw new Error("Choose when you can start.");
  return validateAvailableFrom(
    startChoice === "now"
      ? today
      : startChoice === "two_weeks"
      ? careersDatePlus(today, 14)
      : date.value,
    today,
  ) || (() => {
    throw new Error("Pick your available start date.");
  })();
}
dateBounds();
form.querySelectorAll<HTMLButtonElement>("[data-start-choice]").forEach(
  (button) =>
    button.onclick = () => {
      startChoice = button.dataset.startChoice!;
      form.querySelectorAll<HTMLButtonElement>("[data-start-choice]").forEach(
        (b) => b.setAttribute("aria-pressed", String(b === button)),
      );
      form.querySelector<HTMLElement>("[data-start-date-field]")!.hidden =
        startChoice !== "date";
      date.required = startChoice === "date";
      dateBounds();
      form.querySelector<HTMLElement>("[data-start-summary]")!.textContent =
        startChoice === "now"
          ? "Ready to start right away."
          : startChoice === "two_weeks"
          ? "Available from " + careersDatePlus(careersToday(), 14) + "."
          : "";
      changed();
    },
);
attachEmailShortcuts(
  form.elements.namedItem("email") as HTMLInputElement,
  form.querySelector("[data-email-domains]")!,
  form.querySelector("[data-email-typo]")!,
);
function refreshChips() {
  for (const group of ["skills", "days", "sessions"] as const) {
    form.querySelectorAll<HTMLButtonElement>(`[data-chip="${group}"]`).forEach(
      (button) =>
        button.setAttribute(
          "aria-pressed",
          String(selections[group].has(button.dataset.value!)),
        ),
    );
  }
  for (const group of ["days", "sessions"] as const) {
    const values = group === "days" ? WORK_DAYS : WORK_SESSIONS;
    form.querySelector(`[data-all="${group}"]`)!.setAttribute(
      "aria-pressed",
      String(values.every((value) => selections[group].has(value))),
    );
  }
}
form.querySelectorAll<HTMLButtonElement>("[data-chip]").forEach((button) =>
  button.onclick = () => {
    const set = selections[button.dataset.chip as keyof typeof selections],
      value = button.dataset.value!;
    if (set.has(value)) set.delete(value);
    else set.add(value);
    refreshChips();
    changed();
  }
);
form.querySelectorAll<HTMLButtonElement>("[data-all]").forEach((button) =>
  button.onclick = () => {
    const group = button.dataset.all as "days" | "sessions",
      values = group === "days" ? WORK_DAYS : WORK_SESSIONS,
      set = selections[group],
      all = values.every((value) => set.has(value));
    set.clear();
    if (!all) values.forEach((value) => set.add(value));
    refreshChips();
    changed();
  }
);
form.querySelectorAll<HTMLButtonElement>("[data-bool]").forEach((button) =>
  button.onclick = () => {
    const key = button.dataset.bool as keyof typeof answers;
    answers[key] = button.dataset.value === "true";
    form.querySelectorAll<HTMLButtonElement>(`[data-bool="${key}"]`).forEach(
      (b) => b.setAttribute("aria-pressed", String(b === button)),
    );
    changed();
  }
);
const resumeInput = form.querySelector<HTMLInputElement>("[name=resume]")!,
  resumeSummary = form.querySelector<HTMLElement>("[data-resume-summary]")!;
const size = (bytes: number) =>
  bytes < 1024 * 1024
    ? Math.max(1, Math.round(bytes / 1024)) + " KB"
    : (bytes / 1024 / 1024).toFixed(1) + " MB";
function setResume(file?: File) {
  if (file) uploadExtension(file, "resume");
  resume = file;
  resumeSummary.hidden = !file;
  resumeSummary.textContent = file
    ? "✓ " + file.name + " · " + size(file.size)
    : "";
  form.querySelector<HTMLElement>("[data-remove-resume]")!.hidden = !file;
  form.querySelector("[data-pick-resume]")!.textContent = file
    ? "Replace"
    : "Choose resume";
  resumeInput.value = "";
  changed();
}
resumeInput.onchange = () => {
  try {
    if (resumeInput.files?.[0]) setResume(resumeInput.files[0]);
  } catch (error) {
    announce(error);
  }
};
form.querySelector<HTMLButtonElement>("[data-pick-resume]")!.onclick = () =>
  resumeInput.click();
form.querySelector<HTMLButtonElement>("[data-remove-resume]")!.onclick = () =>
  setResume();
const photoRoot = form.querySelector<HTMLElement>(
    "[data-careers-photo-editor]",
  )!,
  photoSummary = form.querySelector<HTMLElement>("[data-photo-summary]")!;
function photoState() {
  const pending = photoEditor.isPending,
    file = pending ? undefined : photoEditor.file;
  photoRoot.hidden = !pending && !file;
  photoSummary.hidden = !file;
  photoSummary.textContent = file
    ? "✓ " + file.name + " · " + size(file.size)
    : "";
  form.querySelector<HTMLElement>("[data-clear-photo]")!.hidden = !file;
  form.querySelector("[data-pick-photo]")!.textContent = file
    ? "Replace photo"
    : "Choose photo";
}
const photoEditor = attachPhotoCrop(photoRoot, undefined, {
  maxBytes: 5 * 1024 * 1024,
  onChange: () => {
    changed();
    photoState();
    if (photoEditor.file) {
      photoRoot.querySelector<HTMLElement>(".photo-status")!.textContent =
        "Ready to send with your application.";
    }
  },
  onStateChange: photoState,
});
function pickPhoto(camera = false) {
  photoRoot.hidden = false;
  photoRoot.querySelector<HTMLInputElement>(
    camera ? "[data-photo-camera]" : "[data-photo-file]",
  )!.click();
}
form.querySelector<HTMLButtonElement>("[data-pick-photo]")!.onclick = () =>
  pickPhoto();
form.querySelector<HTMLButtonElement>("[data-take-photo]")!.onclick = () =>
  pickPhoto(true);
form.querySelector<HTMLButtonElement>("[data-clear-photo]")!.onclick = () =>
  photoRoot.querySelector<HTMLButtonElement>("[data-remove-photo]")!.click();
function dropZone(
  element: HTMLElement,
  accept: (file: File) => void,
  pick: () => void,
) {
  element.addEventListener("dragover", (event) => {
    event.preventDefault();
    element.classList.add("is-over");
    if (event.dataTransfer) event.dataTransfer.dropEffect = "copy";
  });
  element.addEventListener(
    "dragleave",
    () => element.classList.remove("is-over"),
  );
  element.addEventListener("drop", (event) => {
    event.preventDefault();
    element.classList.remove("is-over");
    try {
      if (event.dataTransfer?.files.length !== 1) {
        throw new Error("Choose one file at a time.");
      }
      accept(event.dataTransfer.files[0]);
    } catch (error) {
      announce(error);
    }
  });
  element.addEventListener("click", (event) => {
    if (
      event.target instanceof Element &&
      !event.target.closest("button,input,a,[data-careers-photo-editor]")
    ) pick();
  });
}
dropZone(
  form.querySelector("[data-drop-resume]")!,
  setResume,
  () => resumeInput.click(),
);
dropZone(form.querySelector("[data-drop-photo]")!, (file) => {
  uploadExtension(file, "photo");
  photoRoot.hidden = false;
  photoEditor.choose(file);
}, () => pickPhoto());
window.addEventListener("pagehide", (event) => {
  if (!event.persisted) photoEditor.dispose();
});
form.addEventListener("input", changed);
function setStep(value: number, focus = true) {
  step = value;
  steps.forEach((section, i) => section.hidden = i !== value);
  back.hidden = value === 0;
  next.hidden = value === 2;
  submit.hidden = value !== 2;
  const labels = ["About you", "Skills & availability", "Resume & photo"];
  card.querySelector("[data-step-count]")!.textContent = `Step ${
    value + 1
  } of 3`;
  card.querySelector<HTMLElement>("[data-progress-fill]")!.style.width =
    ((value + 1) / 3 * 100) + "%";
  const progress = card.querySelector("[role=progressbar]")!;
  progress.setAttribute("aria-valuenow", String(value + 1));
  progress.setAttribute(
    "aria-valuetext",
    `Step ${value + 1} of 3: ${labels[value]}`,
  );
  card.querySelectorAll("[data-step-indicator]").forEach((item, i) => {
    if (i === value) item.setAttribute("aria-current", "step");
    else item.removeAttribute("aria-current");
  });
  status.textContent = "";
  if (focus) {
    const title = steps[value].querySelector<HTMLElement>("h3")!;
    title.focus({ preventScroll: true });
    card.scrollIntoView({
      block: "start",
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches
        ? "instant"
        : "smooth",
    });
  }
}
function validateStep(value: number) {
  if (value === 0) {
    dateBounds();
    for (const input of steps[0].querySelectorAll<HTMLInputElement>("input")) {
      if (input.closest("[hidden]")) continue;
      if (!input.reportValidity()) throw new Error(input.validationMessage);
    }
    if (
      !/^\+[1-9]\d{7,14}$/.test(
        applicationPhone(String(new FormData(form).get("phone") || "")),
      )
    ) throw new Error("Enter a valid phone number.");
    startDate();
  } else if (value === 1) {
    if (!selections.days.size) {
      throw new Error("Choose at least one day you can work.");
    }
    if (!selections.sessions.size) {
      throw new Error("Choose at least one shift.");
    }
    if (answers.has_vehicle === null || answers.has_drivers_license === null) {
      throw new Error(
        "Please choose Yes or No for both vehicle and driver’s licence.",
      );
    }
    const note = form.querySelector<HTMLTextAreaElement>("[name=note]")!;
    if (!note.reportValidity()) throw new Error(note.validationMessage);
  } else {
    if (!resume) throw new Error("Attach your PDF or Word resume.");
    uploadExtension(resume, "resume");
    const photo = photoEditor.file;
    if (photo) uploadExtension(photo, "photo");
    if (!form.querySelector<HTMLInputElement>("[name=consent]")!.checked) {
      throw new Error("Please tick the consent box to send your application.");
    }
  }
}
next.onclick = () => {
  try {
    validateStep(step);
    setStep(step + 1);
  } catch (error) {
    announce(error);
  }
};
back.onclick = () => setStep(step - 1);
form.onsubmit = async (event) => {
  event.preventDefault();
  if (step < 2) {
    next.click();
    return;
  }
  for (let i = 0; i < 3; i++) {
    try {
      validateStep(i);
    } catch (error) {
      setStep(i);
      announce(error);
      return;
    }
  }
  submit.disabled = true;
  next.disabled = true;
  back.disabled = true;
  status.textContent = "Sending your application privately…";
  try {
    const fields = new FormData(form);
    const input: ApplicationInput = {
      name: String(fields.get("name") || ""),
      phone: String(fields.get("phone") || ""),
      email: String(fields.get("email") || ""),
      city: String(fields.get("city") || ""),
      skills: [...selections.skills],
      availability: {
        days: [...selections.days],
        sessions: [...selections.sessions],
      },
      has_vehicle: answers.has_vehicle!,
      has_drivers_license: answers.has_drivers_license!,
      available_from: startDate(),
      note: String(fields.get("note") || ""),
      consent: fields.has("consent"),
    };
    const normalized = validateApplication(input), photo = photoEditor.file;
    const body = new FormData();
    body.set("request_id", requestId);
    body.set("application", JSON.stringify(normalized));
    body.set("website", String(fields.get("website") || ""));
    body.set("resume", resume!);
    if (photo) body.set("photo", photo);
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
    card.querySelectorAll<HTMLElement>(
      ".careers-form-top,.careers-progress,.careers-step-labels",
    ).forEach((el) => el.hidden = true);
    const thanks = card.querySelector<HTMLElement>("[data-thanks]")!;
    thanks.querySelector("#thanks-title")!.textContent = "Thanks, " +
      normalized.name.split(/\s+/)[0] + "!";
    thanks.querySelector("[data-thanks-reference]")!.textContent =
      result.reference
        ? "Your reference: #" + result.reference
        : "Your application has been received.";
    thanks.hidden = false;
    thanks.focus({ preventScroll: true });
    thanks.scrollIntoView({ block: "center", behavior: "smooth" });
  } catch (error) {
    announce(error);
  } finally {
    submit.disabled = false;
    next.disabled = false;
    back.disabled = false;
  }
};
setStep(0, false);
