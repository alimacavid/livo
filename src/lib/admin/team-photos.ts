import {phoneControl} from "./phone-control";
import { type Booking } from "./model";
import type { Person, Roster } from "./roster-model";
const esc = (value: unknown) =>
  String(value ?? "").replace(
    /[&<>"']/g,
    (c) => ({
      "&": "&amp;",
      "<": "&lt;",
      ">": "&gt;",
      '"': "&quot;",
      "'": "&#39;",
    }[c]!),
  );
let roster: Roster | undefined, installed = false;
export function setPhotoRoster(value: Roster) {
  roster = value;
  if (installed) return;
  installed = true;
  document.addEventListener("error", (event) => {
    const image = event.target;
    if (
      !(image instanceof HTMLImageElement) || !image.closest(".job-team-photos")
    ) return;
    const person = roster?.people.find((p) =>
      p.id ===
        image.closest<HTMLElement>("[data-team-person]")?.dataset.teamPerson
    );
    if (person) {
      const fallback = document.createElement("span");
      fallback.setAttribute("aria-hidden", "true");
      fallback.textContent = person.name.trim().split(/\s+/).map((n) => n[0])
        .slice(0, 2).join("");
      image.replaceWith(fallback);
    }
  }, true);
  document.addEventListener("click", (event) => {
    const button = event.target instanceof Element
      ? event.target.closest<HTMLElement>("[data-team-person],[data-team-more]")
      : null;
    if (!button) return;
    event.preventDefault();
    event.stopPropagation();
    const ids = (button.dataset.teamPerson || button.dataset.teamMore || "")
        .split(","),
      people = ids.map((id) => roster?.people.find((p) => p.id === id)).filter(
        Boolean,
      ) as Person[];
    if (!people.length) return;
    const dialog = document.createElement("dialog");
    dialog.className = "phase2-dialog team-contact-dialog";
    const title = document.createElement("h2");
    title.textContent = people.length === 1 ? people[0].name : "Team contacts";
    dialog.append(title);
    for (const person of people) {
      const row = document.createElement("p"),
        name = document.createElement("strong"),
        phone = document.createElement("span");
      name.textContent = person.name;
      phone.innerHTML = phoneControl(person.phone,person.name);
      row.append(name, document.createElement("br"), phone);
      dialog.append(row);
    }
    const close = document.createElement("button");
    close.type = "button";
    close.textContent = "Close";
    close.onclick = () => dialog.close();
    dialog.append(close);
    dialog.onclose = () => dialog.remove();
    document.body.append(dialog);
    dialog.showModal();
  });
}
export function teamPhotos(job: Booking, state = roster) {
  if (!state) return "";
  const daily = state.daily.find((t) =>
      t.date === job.visit_date && t.team_id === job.team_id
    ),
    lead = daily?.lead_id || job.crew_lead_id;
  const ids = job.team_id
    ? state.members.filter((m) =>
      m.date === job.visit_date && m.team_id === job.team_id
    ).map((m) => m.person_id)
    : lead
    ? [lead]
    : [];
  const people = [...new Set(ids)].map((id) =>
    state.people.find((p) => p.id === id)
  ).filter(Boolean) as Person[];
  people.sort((a, b) => Number(b.id === lead) - Number(a.id === lead));
  if (!people.length) return "";
  return `<div class="job-team-photos" role="group" aria-label="Team for ${
    esc(job.customer_name)
  }">${
    people.slice(0, 3).map((p) =>
      `<button type="button" class="team-photo-button ${
        p.id === lead ? "team-photo-lead" : ""
      }" data-team-person="${esc(p.id)}" aria-label="Contact ${esc(p.name)}${
        p.id === lead ? ", Lead" : ""
      }"><span class="person-avatar small-avatar">${
        p.photo_url
          ? `<img src="${esc(p.photo_url)}" width="32" height="32" alt=""/>`
          : `<span aria-hidden="true">${
            esc(
              p.name.trim().split(/\s+/).map((n) => n[0]).slice(0, 2).join(""),
            )
          }</span>`
      }</span></button>`
    ).join("")
  }${
    people.length > 3
      ? `<button type="button" class="team-more-photos" data-team-more="${
        esc(people.slice(3).map((p) => p.id).join(","))
      }" aria-label="Show ${people.length - 3} more team contacts">+${
        people.length - 3
      }</button>`
      : ""
  }</div>`;
}
