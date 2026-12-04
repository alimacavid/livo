import {phoneControl} from "./phone-control";
import {applications,applicationAction,applicantSkills,exportTeam,type Application} from "./careers-admin";
import {attachPhotoCrop} from "./photo-crop";
import {TEAM_SOURCES,WORK_DAYS,WORK_SESSIONS,WORK_SHIFT_HINT,workerAvailability,workerShiftLabel} from "../../../supabase/functions/_shared/team-schema";
import {setPhotoRoster,teamPhotos} from "./team-photos";
import {attachSmartSearch} from "./smart-search";
import {searchItems} from "./search-model";
import {cacheSearchPeople} from "./search-data";
import {bulkLockPlan,lockPreset,addLockMonths,lockDatePast} from "./bulk-lock";
import {lockScopeServices,lockScopeIncludes} from "./lock-scope";
import {icon} from "./icons";
import {displaySessions,serviceMissing,matchesServiceFilter,monthDates,shiftMonth} from "./board-display";
import {autoDayPlan} from "./auto-day-plan";
import { adminHref, load } from "./data";
import {
  saveServiceNeeds,
  createJobTeam,
  saveSkill,
  saveTeamPlan,
  assignJob,
  copyYesterday,
  loadRoster,
  movePerson,
  removeDailyTeam,
  saveLunch,
  savePerson,
  setPersonActive,
  saveServiceLength,
  setBlocks,
  setScheduleLocks,
  applyBulkLocks,
  setLead,
} from "./roster-data";
import { ROSTER_SERVICES, SESSION_HOURS } from "./roster-catalog";
import {
  type DailyTeam,
  datePlus,
  daysWorked,
  eligibleTeam,
  assignmentReason,
  autoTeam,
  needsOf,
  missingNeeds,
  crewWarning,
  trainingDateError,
  teamServices,
  type Skill,
  lunchLabel,
  membersOf,
  monday,
  occupiedSessions,
  oldEvening,
  type Person,
  type Roster,
  serviceLength,
  serviceOf,
  type Session,
  sessionLabel,
  sessionOf,
  SESSIONS,
  teamBlocked,
  teamJobs,
  teamSkills,
} from "./roster-model";
import {
  type Booking,
  bookingServiceName,
  money,
  formatAddress,
  city,
  localParts,
  phone,
} from "./model";
const root = () => document.getElementById("content")!;
const feedback = () => document.getElementById("feedback")!;
const esc = (s: unknown) =>
  String(s ?? "").replace(
    /[&<>"']/g,
    (c) =>
      ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[
        c
      ]!,
  );
const nice = (d: string) =>
  new Date(d + "T12:00:00Z").toLocaleDateString("en-CA", {
    timeZone: "UTC",
    weekday: "short",
    month: "short",
    day: "numeric",
  });
const service = (id: string) => ROSTER_SERVICES.find((s) => s.id === id);
let skillCatalog: Skill[] = [];
const skill = (id: string) =>
  `<span class="skill service-${esc(service(id)?.division || "other")}">${
    esc(skillCatalog.find(s => s.id === id)?.name || service(id)?.name || id)
  }</span>`;
function avatar(person: Person, small = false) {
  return `<span class="person-avatar ${small ? "small-avatar" : ""}">${
    person.photo_url
      ? `<img src="${esc(person.photo_url)}" width="48" height="48" alt="${
        esc(person.name)
      }"/>`
      : `<span aria-hidden="true">${
        esc(
          person.name.trim().split(/\s+/).map((n) => n[0]).slice(0, 2).join(""),
        )
      }</span>`
  }</span>`;
}
function panel(title: string, body: string) {
  const el = document.createElement("dialog");
  el.className = "phase2-dialog roster-dialog";
  el.innerHTML = `<div class="section-head"><h2>${
    esc(title)
  }</h2><button type="button" data-close>Close</button></div>${body}<p class="dialog-status" role="status"></p>`;
  document.body.append(el);
  el.querySelector("[data-close]")!.addEventListener("click", () => el.close());
  el.addEventListener("close", () => el.remove());
  el.showModal();
  return el;
}
async function run(
  control: HTMLElement,
  action: () => Promise<unknown>,
  message = "Saved.",
) {
  const buttons = [
    ...control.querySelectorAll<HTMLButtonElement>("button"),
    ...(control instanceof HTMLButtonElement ? [control] : []),
  ];
  buttons.forEach((b) => b.disabled = true);
  const status = control.closest("dialog")?.querySelector(".dialog-status") ||
    feedback();
  status.textContent = "Saving…";
  feedback().className = "";
  try {
    await action();
    status.textContent = message;
  } catch (e) {
    status.textContent = (e as Error).message;
    if (status === feedback()) feedback().className = "error";
  } finally {
    buttons.forEach((b) => b.disabled = false);
  }
}
function fail(e: unknown) {
  feedback().className = "error";
  feedback().textContent = (e as Error).message;
}
let peopleQuery = "";
let peopleFilter = "all",
  chosenDate = new URLSearchParams(location.search).get("date") ||
    localParts().date;
if (!/^\d{4}-\d{2}-\d{2}$/.test(chosenDate)) chosenDate = localParts().date;
let scheduleView = ["week","month"].includes(new URLSearchParams(location.search).get("view")||"")?new URLSearchParams(location.search).get("view")!:"day", serviceFilter = "", teamUpView = new URLSearchParams(location.search).get("view")==="week"?"week":"day";
let lockService="";
const weekMode=()=>document.body.dataset.page==="team-up"?teamUpView==="week":scheduleView==="week";
const mobile = matchMedia("(max-width:760px)");
mobile.addEventListener("change", () => {
  if (document.body.dataset.page === "schedule") void renderSchedule();
});
function dateControls() {
 const month=document.body.dataset.page==="schedule" && scheduleView==="month",period=month?"month":weekMode()?"week":"day";
 return `<div class="roster-date"><button type="button" data-date-shift="-1" aria-label="Previous ${period}">${period==="day"?"‹":"Previous "+period}</button><label class="sr-only" for="roster-date">Roster date</label><input id="roster-date" type="date" value="${chosenDate}"/><button type="button" data-date-shift="1" aria-label="Next ${period}">${period==="day"?"›":"Next "+period}</button><button type="button" data-date-today>${period==="day"?"Today":"This "+period}</button></div>`;
}
function bindDate(refresh: () => Promise<void>) {
  root().querySelectorAll<HTMLButtonElement>("[data-date-shift]").forEach((b) =>
    b.onclick = () => {
      if(document.body.dataset.page==="schedule" && scheduleView==="month")chosenDate=shiftMonth(chosenDate,Number(b.dataset.dateShift));
      else chosenDate = datePlus(
        chosenDate,
        Number(b.dataset.dateShift) *
          (weekMode()
            ? 7
            : 1),
      );
      void refresh();
    }
  );
  root().querySelector<HTMLInputElement>("#roster-date")!.onchange = (e) => {
    const value = (e.target as HTMLInputElement).value;
    if (value) {
      chosenDate = value;
      void refresh();
    }
  };
  root().querySelector<HTMLButtonElement>("[data-date-today]")!.onclick =
    () => {
      chosenDate = localParts().date;
      void refresh();
    };
}
export async function renderPeople() {
  try {
    const state = await loadRoster();
    let apps:Application[]=[];let applicationsError="";try{apps=await applications();}catch(error){applicationsError=(error as Error).message;}
    state.people=state.people.filter(p=>p.status!=="applicant"||apps.some(a=>a.person_id===p.id&&!a.approved_at&&a.ready_at));
    const counts = {
        all: state.people.length,
        active: state.people.filter((p) => p.active).length,
        off: state.people.filter((p) => !p.active&&p.status!=="applicant").length,
        applicants:state.people.filter(p=>p.status==="applicant").length,
      };
    skillCatalog = state.skills || [];
    const peopleItems=cacheSearchPeople(state.people,skillCatalog);
    const requestedPerson=new URLSearchParams(location.search).get("person");
    if(requestedPerson && !peopleQuery)peopleQuery=state.people.find(p=>p.id===requestedPerson)?.name||"";
    const shown = state.people.filter((p) =>
      peopleFilter === "all" ||
      (peopleFilter === "applicants"?p.status==="applicant":peopleFilter === "active" ? p.active : !p.active&&p.status!=="applicant")
    );
    root().innerHTML =
      `${applicationsError?`<p class="muted" role="status">${esc(applicationsError)}</p>`:""}<div class="roster-toolbar"><p>Your crew, their skills, and who is working</p><div class="segmented" aria-label="People filter">${
        Object.entries(counts).map(([key, count]) =>
          `<button data-people-filter="${key}" aria-pressed="${
            key === peopleFilter
          }">${
            key === "all" ? "All" : key === "active" ? "Active" : key === "applicants"?"Applicants":"Off"
          } ${count}</button>`
        ).join("")
      }</div><button id="export-team">Export team</button><button id="skill-settings">Skill settings</button><button class="new-booking" id="add-person">+ Add person</button></div><label class="field people-search-field">Search people<input id="people-search" type="search" placeholder="Name, phone or skill" value="${esc(peopleQuery)}"/></label><p id="people-search-count" class="muted" role="status"></p><div class="people-grid">${
        shown.map((p) =>
          `<article class="person-card ${
            p.active || p.status==="applicant" ? "" : "person-off"
          }" data-person-card="${esc(p.id)}"><button type="button" class="person-card-hit" data-open-person="${esc(p.id)}" aria-label="${p.status==="applicant"?"Review applicant":"Edit person"} ${esc(p.name)}"></button><div class="person-card-head">${
            avatar(p)
          }<div><h2>${esc(p.name)}</h2>${p.status==="applicant"?'<span class="person-applicant-badge">Applicant</span>':''}<p>${p.status==="applicant"?'':esc(p.role)+' · '}${phoneControl(p.phone,p.name)}</p><small class="person-source">Source: ${esc(TEAM_SOURCES[p.source||"livo_staff"])}${p.status==="staff"&&p.source==="careers_page"&&!p.skills.length?" · LIVO training needed":""}</small></div><button class="person-switch" ${p.status==="applicant"?"hidden":""} role="switch" aria-checked="${p.active}" aria-label="Active status for ${
            esc(p.name)
          }" data-toggle-person="${
            esc(p.id)
          }"><span class="switch-track" aria-hidden="true"></span>${
            p.active ? "Active" : "Off"
          }</button></div><h3 class="eyebrow">Skills</h3><div class="skill-list">${
            (p.status==="applicant"?[]:p.skills).map(id => `<span class="trained-skill">${skill(id)}<small>${p.training_dates?.[id] ? 'Trained on '+esc(p.training_dates[id]) : 'Training date needed'}</small></span>`).join("") ||
            (p.status==="applicant"?`<span class="muted">Claimed: ${esc(applicantSkills(apps.find(a=>a.person_id===p.id))||"No skills selected")}<br/>LIVO training required</span>`:'<span class="muted">No verified skills yet</span>')
          }</div><footer><span>${
            daysWorked(state, p.id, localParts().date)
          } day${daysWorked(state,p.id,localParts().date)===1?"":"s"} worked</span><button class="text-action" data-edit-person="${
            esc(p.id)
          }">${p.status==="applicant"?"Review":"Edit"}<span class="sr-only"> ${
            esc(p.name)
          }</span></button></footer></article>`
        ).join("") || '<p class="empty">No people in this filter.</p>'
      }</div><p class="roster-help">A team can take a service when at least one active member has that skill.</p>`;
    const peopleSearch=document.getElementById("people-search") as HTMLInputElement;
    const applySearch=(query:string)=>{
      peopleQuery=query;
      const matches=searchItems(peopleItems,query.length>=2?query:"");
      let visible=0;root().querySelectorAll<HTMLElement>("[data-person-card]").forEach(card=>{card.hidden=!matches.some(item=>item.id===card.dataset.personCard);if(!card.hidden)visible++;});
      document.getElementById("people-search-count")!.textContent=visible+" matching people";
    };
    attachSmartSearch(peopleSearch,{label:"People",items:()=>peopleItems.filter(item=>shown.some(p=>p.id===item.id)),onQuery:applySearch,onSelect:item=>{peopleSearch.value=item.label;applySearch(item.label);root().querySelector<HTMLElement>(`[data-person-card="${CSS.escape(item.id)}"]`)?.scrollIntoView({block:"nearest"});},onSeeAll:()=>document.querySelector(".people-grid")?.scrollIntoView({block:"start"})});
    applySearch(peopleQuery);
    const requestedApplication=new URLSearchParams(location.search).get("application"),requestedApp=apps.find(a=>a.id===requestedApplication&&!a.approved_at);if(requestedApp&&!document.querySelector("dialog")){const person=state.people.find(p=>p.id===requestedApp.person_id);if(person)reviewApplicant(person,requestedApp);}
    root().querySelectorAll<HTMLButtonElement>("[data-people-filter]").forEach(
      (b) =>
        b.onclick = () => {
          peopleFilter = b.dataset.peopleFilter!;
          void renderPeople();
        },
    );
    document.getElementById("skill-settings")!.onclick = () => skillSettings(state);
    document.getElementById("add-person")!.onclick = () => editPerson();
    document.getElementById("export-team")!.onclick=()=>{const el=panel("Export team",`<p>Downloads people.json, people.csv and private team photos in a ZIP. IDs and training dates are preserved for VORX.</p><label class="check"><input type="checkbox" id="export-applicants"/> Include applicants (unverified skills)</label><button class="primary" id="download-team">Download ZIP</button>`);el.querySelector<HTMLButtonElement>("#download-team")!.onclick=e=>void run(e.currentTarget as HTMLElement,()=>exportTeam(state,el.querySelector<HTMLInputElement>("#export-applicants")!.checked),"Export downloaded. Keep this file private.");};
    root().querySelectorAll<HTMLButtonElement>("[data-edit-person],[data-open-person]").forEach(
      (b) =>
        b.onclick = () =>
          {const person=state.people.find(p=>p.id===(b.dataset.editPerson||b.dataset.openPerson))!;if(person.status==="applicant")reviewApplicant(person,apps.find(a=>a.person_id===person.id)!);else editPerson(person);},
    );
    root().querySelectorAll<HTMLButtonElement>("[data-toggle-person]").forEach(
      (b) =>
        b.onclick = () => {
          const p = state.people.find((p) => p.id === b.dataset.togglePerson)!;
          void run(b, async () => {
            await setPersonActive(p.id, !p.active);
            await renderPeople();
          });
        },
    );
  } catch (e) {
    fail(e);
  }
}
function reviewApplicant(person:Person,app:Application){
 const requestId=crypto.randomUUID();
 const el=panel('Application · '+person.name,`<p><strong>Applicant</strong> · Source: Careers page</p><p>${phoneControl(person.phone,person.name)} · ${esc(person.email)} · ${esc(person.city)}</p><h3>Claimed skills</h3><p>${esc(applicantSkills(app)||'None selected')} — not verified</p><h3>Available from</h3><p>${esc(person.available_from||"Not specified")}</p><h3>Availability</h3><p>${esc(person.availability?.days.join(', '))}<br/>${esc(workerAvailability(person.availability).sessions.map(workerShiftLabel).join(', '))}</p><p>Vehicle: ${person.has_vehicle?'Yes':'No'} · Driver’s licence: ${person.has_drivers_license?'Yes':'No'}</p><p class="application-note">${esc(app.note)}</p><div class="actions"><button type="button" data-app-files>View private resume / photo</button><button type="button" class="primary" data-app-approve>Approve → Crew</button><button type="button" data-app-reject>Reject and delete</button></div><div data-app-links></div><p class="muted">Approving keeps this person’s ID. They stay Off until LIVO training dates are recorded. Rejecting deletes the application and its private files.</p>`);
 el.querySelector<HTMLButtonElement>('[data-app-files]')!.onclick=e=>void run(el,async()=>{const result=await applicationAction(app,'view',requestId),target=el.querySelector('[data-app-links]')!;target.replaceChildren();if(result.demo){target.textContent='Fixture only: no live private files are opened.';return;}for(const [key,url] of Object.entries(result.links)){if(typeof url!=='string')continue;const a=document.createElement('a');a.href=url;a.target='_blank';a.rel='noopener';a.textContent=key==='resume'?'Open resume':'Open photo';target.append(a,document.createElement('br'));} },'Private links expire in 5 minutes.');
 el.querySelector<HTMLButtonElement>('[data-app-approve]')!.onclick=e=>void run(el,async()=>{await applicationAction(app,'approve',requestId);el.close();await renderPeople();},'Approved, awaiting training.');
 el.querySelector<HTMLButtonElement>('[data-app-reject]')!.onclick=e=>{if(!confirm('Reject this application and permanently delete its private files?'))return;void run(el,async()=>{await applicationAction(app,'reject',requestId);el.close();await renderPeople();});};
}
function editPerson(existing?: Person) {
  const person: Person = existing
    ? { ...existing, skills: [...existing.skills] }
    : {
      id: crypto.randomUUID(),
      name: "",
      phone: "",
      role: "Crew",
      active: true,
      photo_path: null,
      skills: [],
    };
  const el = panel(
    existing ? "Edit person" : "Add person",
    `<form id="person-form"><div data-person-photo-editor></div><label class="field">Name<input name="name" value="${
      esc(person.name)
    }" required maxlength="120"/></label><label class="field">Phone<input name="phone" type="tel" value="${
      esc(person.phone)
    }" required/></label><label class="field">Email<input name="email" type="email" maxlength="200" value="${esc(person.email||'')}"/></label><label class="field">City<input name="city" maxlength="120" value="${esc(person.city||'')}"/></label><label class="field">Source<select name="source">${Object.entries(TEAM_SOURCES).map(([id,label])=>`<option value="${id}" ${(person.source||'livo_staff')===id?'selected':''}>${label}</option>`).join('')}</select></label><fieldset class="skill-checkboxes"><legend>Worker availability (optional)</legend>${WORK_DAYS.map(day=>`<label class="check"><input type="checkbox" name="availability_days" value="${day}" ${person.availability?.days.includes(day)?'checked':''}/>${day}</label>`).join('')}${WORK_SESSIONS.map(session=>`<label class="check"><input type="checkbox" name="availability_sessions" value="${session}" ${workerAvailability(person.availability).sessions.includes(session)?'checked':''}/>${esc(workerShiftLabel(session))}</label>`).join('')}<button type="button" data-any-worker-time>Any time</button><p class="muted">${esc(WORK_SHIFT_HINT)}</p></fieldset><label class="check"><input type="checkbox" name="has_vehicle" ${person.has_vehicle?'checked':''}/> Has vehicle</label><label class="check"><input type="checkbox" name="has_drivers_license" ${person.has_drivers_license?'checked':''}/> Has driver's licence</label><label class="field">Role<select name="role"><option ${
      person.role === "Crew" ? "selected" : ""
    }>Crew</option><option ${
      person.role === "Lead" ? "selected" : ""
    }>Lead</option></select></label><label class="check"><input type="checkbox" name="active" ${
      person.active ? "checked" : ""
    }/> Active</label><fieldset class="skill-checkboxes"><legend>LIVO service skills</legend>${
      skillCatalog.map((s) =>
        `<div class="training-skill-row"><label class="check"><input type="checkbox" name="skills" value="${
          esc(s.id)
        }" ${person.skills.includes(s.id) ? "checked" : ""}/> ${
          esc(s.name)
        }</label><label class="field training-date" ${person.skills.includes(s.id) ? '' : 'hidden'}>Trained on<span class="sr-only"> ${esc(s.name)}</span><input type="date" name="trained:${esc(s.id)}" min="2020-01-01" max="${localParts().date}" value="${esc(person.training_dates?.[s.id] || '')}" ${person.skills.includes(s.id) ? 'required' : 'disabled'}/></label></div>`
      ).join("")
    }</fieldset><button class="primary">Save person</button></form>`,
  );
  const form = el.querySelector("form")!;
  form.querySelector<HTMLButtonElement>('[data-any-worker-time]')!.onclick=()=>{const inputs=[...form.querySelectorAll<HTMLInputElement>('[name=availability_sessions]')],all=inputs.every(input=>input.checked);inputs.forEach(input=>input.checked=!all);};
  const photoEditor=attachPhotoCrop(form.querySelector<HTMLElement>('[data-person-photo-editor]')!,person.photo_url);
  el.addEventListener('close',()=>photoEditor.dispose(),{once:true});
  const validateDate = (input: HTMLInputElement) => {
    const message=input.disabled?'':input.validity.badInput?'Enter a complete, real Trained on date.':trainingDateError(input.value);
    input.setCustomValidity(message);
    return message;
  };
  const showDateError = (input: HTMLInputElement) => {
    const message=validateDate(input) || 'Enter a complete, real Trained on date.';
    el.querySelector('.dialog-status')!.textContent=message;
  };
  form.querySelectorAll<HTMLInputElement>('.training-date input').forEach(input=>{
    input.oninput=()=>{const message=validateDate(input);el.querySelector('.dialog-status')!.textContent=message;};
    input.addEventListener('invalid',()=>showDateError(input));
    validateDate(input);
  });
  form.querySelectorAll<HTMLInputElement>('[name=skills]').forEach(input => input.onchange = () => {
    const row=input.closest('.training-skill-row')!, date=row.querySelector<HTMLInputElement>('input[type=date]')!, label=row.querySelector<HTMLElement>('.training-date')!;
    label.hidden=!input.checked;date.disabled=!input.checked;date.required=input.checked;validateDate(date);
    if (input.checked) date.focus();
  });
  form.onsubmit = (e) => {
    e.preventDefault();
    void run(form, async () => {
      const f = new FormData(form),
        name = String(f.get("name")).trim(),
        normalized = phone(String(f.get("phone")));
      if (!name || !/^\+[1-9]\d{7,14}$/.test(normalized)) {
        throw new Error("Enter a name and valid phone number.");
      }
      Object.assign(person, {
        name,
        phone: normalized,
        role: f.get("role"),
        active: f.has("active"),
        email:String(f.get('email')||''),city:String(f.get('city')||''),source:String(f.get('source')||'livo_staff'),availability:{days:f.getAll('availability_days').map(String),sessions:f.getAll('availability_sessions').map(String)},has_vehicle:f.has('has_vehicle'),has_drivers_license:f.has('has_drivers_license'),
        skills: f.getAll("skills").map(String),
        training_dates: Object.fromEntries(f.getAll("skills").map(id => [String(id),String(f.get("trained:"+id) || "")])),
      });
      const photo = photoEditor.file;
      if(photoEditor.removed){person.photo_path=null;delete person.photo_url;}
      await savePerson(person, photo);
      el.close();
      await renderPeople();
    });
  };
}
function teamEditor(date: string, state: Roster, existing?: DailyTeam) {
  if (!existing) { void jobTeamEditor(date, state); return; }
  const teamId = existing?.team_id || crypto.randomUUID();
  const el = panel(
    existing ? "Edit team" : "Add team",
    `<form><label class="field">Team name<input name="name" value="${
      esc(existing?.name)
    }" required maxlength="80"/></label><label class="field">Vehicle<input name="vehicle" value="${
      esc(existing?.vehicle)
    }" maxlength="120" placeholder="e.g. Minivan"/></label><fieldset class="team-members"><legend>Members</legend>${state.people.filter(p => p.active).map(p => `<label class="member-choice"><input type="checkbox" name="members" value="${esc(p.id)}" ${existing && membersOf(state, existing).some(m => m.id === p.id) ? "checked" : ""}/>${avatar(p, true)}<span>${esc(p.name)}<small>${p.skills.map(id => esc(skillCatalog.find(s => s.id === id)?.name || id)).join(" · ") || "No verified skills"}${state.members.some(m => m.date === date && m.person_id === p.id && m.team_id !== existing?.team_id) ? " · Moves from another team" : ""}</small></span></label>`).join("")}</fieldset><label class="field">Lead<select name="lead" required></select></label><p class="muted">Three sessions per day, with one job per session. Capacity is automatic.</p><button class="primary">Save team</button></form>`,
  );
  const form = el.querySelector("form")!;
  const refreshLead = () => {
    const selected = new FormData(form).getAll("members").map(String), lead = form.elements.namedItem("lead") as HTMLSelectElement, previous = lead.value || existing?.lead_id;
    lead.innerHTML = `<option value="">Choose lead</option>` + state.people.filter(p => selected.includes(p.id) && p.role === "Lead" && p.active).map(p => `<option value="${esc(p.id)}" ${previous === p.id ? "selected" : ""}>${esc(p.name)}</option>`).join("");
  };
  form.querySelectorAll("[name=members]").forEach(input => input.addEventListener("change", refreshLead)); refreshLead();
  form.onsubmit = (e) => {
    e.preventDefault();
    void run(form, async () => {
      const f = new FormData(form);
      await saveTeamPlan(
        date,
        teamId,
        String(f.get("name")),
        String(f.get("vehicle")),
        f.getAll("members").map(String),
        String(f.get("lead")),
      );
      el.close();
      await renderTeamUp();
    });
  };
}
function movePanel(person: Person, state: Roster) {
  const el = panel(
    `Move ${person.name}`,
    `<form><label class="field">Move to<select name="team"><option value="">Not in a team</option>${
      state.daily.filter((t) => t.date === chosenDate).map((t) =>
        `<option value="${esc(t.team_id)}">${esc(t.name)} · ${
          esc(t.vehicle)
        }</option>`
      ).join("")
    }</select></label><button class="primary">Move person</button></form>`,
  );
  const form = el.querySelector("form")!;
  form.onsubmit = (e) => {
    e.preventDefault();
    void run(form, async () => {
      await movePerson(
        chosenDate,
        person.id,
        String(new FormData(form).get("team")) || null,
      );
      el.close();
      await renderTeamUp();
    });
  };
}

function missingServiceTag(job:Booking) {
 return serviceMissing(job,ROSTER_SERVICES)?`<a class="service-missing-tag" href="${esc(adminHref("/admin/bookings/detail?id="+encodeURIComponent(job.id)))}">Service missing – edit booking</a>`:"";
}
function lockedSession(state:Roster,date:string,session:Session) {
 const teams=state.daily.filter(t=>t.date===date);
 return state.blocks.some(b=>b.date===date && b.session===session && b.team_id===null && b.blocked && lockScopeIncludes(lockService,b.service_id,ROSTER_SERVICES)) ||
   (teams.length>0 && teams.every(t=>teamBlocked(state,date,t.team_id,session,lockService)));
}
function teamDayBoard(state:Roster,jobs:Booking[],card:(b:Booking)=>string,empty:string) {
 const waiting=jobs.filter(b=>!displaySessions(b).length);
 return `<section class="team-day-board"><h2>Jobs for ${esc(nice(chosenDate))}</h2>${!jobs.length?empty:""}${waiting.length?`<div class="day-needs-time"><h3>Needs a time / old windows</h3>${waiting.map(card).join("")}</div>`:""}<div class="day-session-columns">${SESSIONS.map(session=>{
 const booked=jobs.filter(b=>displaySessions(b).includes(session));
 const locked=lockedSession(state,chosenDate,session);
 return `<section class="day-session-column ${locked?"session-locked":""}"><h3>${session}<small>${SESSION_HOURS[session]}</small></h3>${lockBadges(state,chosenDate,session) || (locked?'<p class="locked-label">Locked</p>':"")}${booked.map(card).join("") || (!locked?'<p class="muted">Open</p>':"")}</section>`;
 }).join("")}</div></section>`;
}

function lockScopeOptions(value:string) {
 const divisions=[...new Set(ROSTER_SERVICES.map(s=>s.division))];
 return '<option value="">All services</option><optgroup label="Service groups">'+divisions.map(d=>`<option value="division:${esc(d)}" ${value==="division:"+d?"selected":""}>${esc(ROSTER_SERVICES.find(s=>s.division===d)!.division_name)} · all services</option>`).join("")+'</optgroup><optgroup label="Individual services">'+ROSTER_SERVICES.map(s=>`<option value="${esc(s.id)}" ${s.id===value?"selected":""}>${esc(s.name)}</option>`).join("")+'</optgroup>';
}
function lockBadges(state:Roster,date:string,session:Session) {
 const rows=state.blocks.filter(b=>b.date===date && b.session===session && b.blocked && b.team_id===null && lockScopeIncludes(lockService,b.service_id,ROSTER_SERVICES)),used=new Set<string>();
 const shown:typeof rows=[];
 for(const row of rows){if(used.has(row.scope))continue;const division=service(row.service_id||"")?.division,ids=ROSTER_SERVICES.filter(s=>s.division===division).map(s=>s.id),group=rows.filter(r=>ids.includes(r.service_id||"")&&r.internal_note===row.internal_note);if(division&&ids.length>1&&group.length===ids.length){group.forEach(r=>used.add(r.scope));shown.push({...row,service_id:"division:"+division});}else{used.add(row.scope);shown.push(row);}}
 return shown.map(b=>`<div class="scoped-lock"><strong>${icon("lock")} ${esc(b.service_id?.startsWith("division:")?ROSTER_SERVICES.find(s=>s.division===b.service_id!.slice(9))?.division_name||b.service_id:b.service_id?service(b.service_id)?.name||b.service_id:"All services")} locked</strong>${b.internal_note?`<p class="private-lock-note">Private: ${esc(b.internal_note)}</p>`:""}${document.body.dataset.page==="schedule"?`<button type="button" ${lockDatePast(date)?"disabled":""} data-unlock-date="${date}" data-unlock-session="${session}" data-unlock-service="${esc(b.service_id||"")}">Unlock</button>`:""}</div>`).join("");
}
function weekTable(state:Roster,jobs:Booking[]) {
 const dates=Array.from({length:7},(_,i)=>datePlus(monday(chosenDate),i)),controls=document.body.dataset.page==="schedule";
 return `<div class="week-board panel"><table><caption>Week of ${esc(nice(dates[0]))}</caption><thead><tr><th scope="col">Day</th>${SESSIONS.map(s=>`<th scope="col">${s}<small>${SESSION_HOURS[s]}</small></th>`).join("")}</tr></thead><tbody>${dates.map(date=>`<tr><th scope="row">${controls?`<button type="button" class="day-lock-name" ${lockDatePast(date)?"disabled":""} data-lock-day="${date}">${esc(nice(date))}</button>` : esc(nice(date))}</th>${SESSIONS.map(session=>{
 const booked=jobs.filter(b=>b.kind==="booking" && b.status!=="cancelled" && b.visit_date===date && displaySessions(b).includes(session)),badges=lockBadges(state,date,session),locked=lockedSession(state,date,session);
 const body=`${locked&&!badges?'<strong class="locked-label">Locked</strong>':""}${booked.map(b=>`<span class="week-job service-${esc(service(serviceOf(b,ROSTER_SERVICES)||"")?.division||"other")}"><strong>${esc(b.customer_name)}</strong><span>${esc(service(serviceOf(b,ROSTER_SERVICES)||"")?.name||bookingServiceName(b))}</span></span>`).join("") || (!badges&&!locked?"<span>Open</span>":"")}`;
 return `<td class="${locked||badges?"session-locked":""}">${controls?`<button type="button" class="week-lock-cell" ${lockDatePast(date)?"disabled":""} data-lock-cell="${date}" data-lock-session="${session}" aria-label="${esc(nice(date)+" "+session+" · Lock settings")}">${body}<span class="lock-cell-hint">Lock settings</span></button>`: `<a href="${esc(adminHref("/admin/team-up?date="+date))}" aria-label="${esc(nice(date)+" "+session+" · Open Team-up")}">${body}</a>`}${badges}${booked.map(b=>teamPhotos(b,state)).join("")}${booked.map(missingServiceTag).join("")}</td>`;
 }).join("")}</tr>`).join("")}</tbody></table>${jobs.filter(b=>dates.includes(b.visit_date) && b.kind==="booking" && b.status!=="cancelled" && !displaySessions(b).length).map(b=>`<div class="week-unscheduled"><strong>${esc(b.customer_name)}</strong> · ${esc(b.visit_date)} · ${esc(sessionLabel(b))}${missingServiceTag(b)}</div>`).join("")}</div>`;
}
function monthBoard(state:Roster,jobs:Booking[]) {
 return `<section class="month-board panel"><h2>${esc(new Date(chosenDate.slice(0,7)+"-01T12:00:00Z").toLocaleDateString("en-CA",{timeZone:"UTC",month:"long",year:"numeric"}))}</h2><div class="month-weekdays">${["Mon","Tue","Wed","Thu","Fri","Sat","Sun"].map(d=>`<span>${d}</span>`).join("")}</div><div class="month-days">${monthDates(chosenDate).map(date=>{
 const dayJobs=jobs.filter(b=>b.kind==="booking"&&b.status!=="cancelled"&&b.visit_date===date);
 return `<article class="month-day ${date.slice(0,7)!==chosenDate.slice(0,7)?"outside-month":""}"><button type="button" class="day-lock-name" ${lockDatePast(date)?"disabled":""} data-lock-day="${date}" aria-label="Lock or unlock ${esc(nice(date))}">${esc(nice(date))}</button>${SESSIONS.map(session=>{
 const booked=dayJobs.filter(b=>displaySessions(b).includes(session)),badges=lockBadges(state,date,session),locked=lockedSession(state,date,session);
 return `<div class="${locked||badges?"session-locked":""}"><button type="button" ${lockDatePast(date)?"disabled":""} data-lock-cell="${date}" data-lock-session="${session}" class="month-session ${locked||badges?"month-locked":booked.length?"month-booked":"month-open"}"><span>${session}</span><small>${booked.length?booked.length+" booked"+(locked?" · Locked":""):locked?"Locked":"Open"}</small></button>${badges}${booked.map(b=>teamPhotos(b,state)).join("")}</div>`;
 }).join("")}${dayJobs.filter(b=>!displaySessions(b).length).length?`<small>Needs time: ${dayJobs.filter(b=>!displaySessions(b).length).length}</small>`:""}${dayJobs.filter(b=>serviceMissing(b,ROSTER_SERVICES)).map(b=>`<span class="service-missing-tag">${esc(b.customer_name)} · Service missing – edit booking</span>`).join("")}<button type="button" data-month-day="${date}" class="text-action">Open day</button></article>`;
 }).join("")}</div></section>`;
}
async function confirmExistingLocks(count:number,period:string) {
 const el=panel("Keep existing bookings?",`<p>${count} booking${count===1?"":"s"} already on this ${period} stay booked. Lock remaining availability?</p><div class="actions"><button class="primary" data-confirm-lock>Lock ${period}</button><button data-cancel-lock>Cancel</button></div>`);
 return new Promise<boolean>(resolve=>{let yes=false;el.querySelector<HTMLButtonElement>("[data-confirm-lock]")!.onclick=()=>{yes=true;el.close();};el.querySelector<HTMLButtonElement>("[data-cancel-lock]")!.onclick=()=>el.close();el.addEventListener("close",()=>resolve(yes));});
}
async function scheduleLockPanel(dates:string[],sessions:Session[],state:Roster) {
 const period=dates.length>1?"week":sessions.length===3?"day":"session";
 const el=panel("Lock / Unlock "+(period==="session"?sessions[0]+" · "+nice(dates[0]):period==="day"?nice(dates[0]):"week of "+nice(dates[0])),`<form><label class="field">Only for service:<select name="lock_service">${lockScopeOptions(lockService)}</select></label><label class="field">Private note (optional)<textarea name="private_note" maxlength="50000"></textarea></label><p class="muted">Applies to all teams. Existing jobs stay booked. Private notes are admin-only. Separate service/team locks keep their own scope.</p><div class="actions"><button class="primary" type="submit">Lock ${period}</button><button type="button" data-panel-unlock>Unlock ${period}</button></div></form>`);
 const form=el.querySelector("form")!,select=form.elements.namedItem("lock_service") as HTMLSelectElement,note=form.elements.namedItem("private_note") as HTMLTextAreaElement;
 const fill=()=>{const current=state.blocks.filter(b=>dates.includes(b.date)&&sessions.includes(b.session)&&b.team_id===null&&(select.value?lockScopeServices(select.value,ROSTER_SERVICES).includes(b.service_id||""):!b.service_id));note.value=[...new Set(current.map(b=>b.internal_note).filter(Boolean))].join("\n");};
 select.onchange=fill;fill();
 form.querySelector<HTMLButtonElement>("[data-panel-unlock]")!.onclick=()=>void run(form,async()=>{await setScheduleLocks(dates,sessions,false,undefined,select.value||null);el.close();await renderSchedule();});
 form.onsubmit=e=>{e.preventDefault();void run(form,async()=>{
 const data=await load(),booked=data.bookings.filter(b=>b.kind==="booking"&&b.status!=="cancelled"&&dates.includes(b.visit_date)&&(!select.value||lockScopeServices(select.value,ROSTER_SERVICES).includes(serviceOf(b,ROSTER_SERVICES)||"")));
 if(period!=="session"&&booked.length && !(await confirmExistingLocks(booked.length,period)))return;
 await setScheduleLocks(dates,sessions,true,note.value,select.value||null);el.close();await renderSchedule();
 });};
}

function bulkLockPanel(initialFrom?:string,initialTo?:string) {
 const today=localParts().date,defaults=lockPreset("this-week"),from=initialFrom&&initialFrom>=today?initialFrom:defaults.from,to=initialTo&&initialTo>=from?initialTo:defaults.to;
 const groups=[...new Set(ROSTER_SERVICES.map(s=>s.division))],weekdays=[[1,"Mon"],[2,"Tue"],[3,"Wed"],[4,"Thu"],[5,"Fri"],[6,"Sat"],[0,"Sun"]] as const;
 const el=panel("Bulk lock",`<form id="bulk-lock-form"><p class="muted">Lock or unlock matching dates, sessions and services. Past Vancouver dates are unavailable.</p><div class="bulk-presets">${[["this-week","This week"],["next-week","Next week"],["this-month","This month"],["next-month","Next month"]].map(([value,label])=>`<button type="button" data-lock-preset="${value}">${label}</button>`).join("")}</div><div class="bulk-date-row"><label class="field">From<input name="from" type="date" min="${today}" required value="${from}"/></label><label class="field">To<input name="to" type="date" min="${from}" max="${addLockMonths(from,6)}" required value="${to}"/></label></div><p class="form-hint">Maximum range: six calendar months.</p><fieldset class="bulk-checkboxes"><legend>Days of week</legend>${weekdays.map(([value,label])=>`<label class="check"><input type="checkbox" name="weekdays" value="${value}" checked/>${label}</label>`).join("")}</fieldset><fieldset class="bulk-checkboxes"><legend>Sessions</legend>${SESSIONS.map(session=>`<label class="check"><input type="checkbox" name="sessions" value="${session}" checked/>${session}</label>`).join("")}</fieldset><fieldset class="bulk-services"><legend>Services</legend><label class="check bulk-all-services"><input type="checkbox" data-all-services checked/>All services</label><p id="bulk-services-count" role="status"></p><div class="bulk-service-grid">${groups.map(division=>{
 const group=ROSTER_SERVICES.filter(s=>s.division===division);
 return `<section class="bulk-service-group"><label class="check bulk-group-label"><input type="checkbox" data-bulk-group="${esc(division)}" checked/>${esc(group[0].division_name)}</label>${group.map(service=>`<label class="check"><input type="checkbox" name="services" value="${esc(service.id)}" data-service-group="${esc(division)}" checked/>${esc(service.name)}</label>`).join("")}</section>`;
 }).join("")}</div></fieldset><label class="field">Private note (admin only)<textarea name="note" maxlength="50000"></textarea></label><div class="actions bulk-form-actions"><button type="button" class="primary" data-bulk-action="lock">Lock</button><button type="button" data-bulk-action="unlock">Unlock</button></div></form>`);
 el.classList.add("bulk-lock-dialog");
 const form=el.querySelector("form")!,all=form.querySelector<HTMLInputElement>("[data-all-services]")!,serviceInputs=[...form.querySelectorAll<HTMLInputElement>("[name=services]")],fromInput=form.elements.namedItem("from") as HTMLInputElement,toInput=form.elements.namedItem("to") as HTMLInputElement;
 const refresh=()=>{
 el.querySelector(".dialog-status")!.textContent="";
 const selected=serviceInputs.filter(input=>input.checked).length;
 all.checked=selected===serviceInputs.length;all.indeterminate=selected>0&&selected<serviceInputs.length;
 form.querySelector("#bulk-services-count")!.textContent=selected+" service"+(selected===1?"":"s")+" selected";
 form.querySelectorAll<HTMLInputElement>("[data-bulk-group]").forEach(input=>{const children=serviceInputs.filter(service=>service.dataset.serviceGroup===input.dataset.bulkGroup),count=children.filter(service=>service.checked).length;input.checked=count===children.length;input.indeterminate=count>0&&count<children.length;});
 fromInput.min=localParts().date;toInput.min=fromInput.value||localParts().date;toInput.max=fromInput.value?addLockMonths(fromInput.value,6):"";
 };
 all.onchange=()=>{serviceInputs.forEach(input=>input.checked=all.checked);refresh();};
 serviceInputs.forEach(input=>input.onchange=refresh);
 form.querySelectorAll<HTMLInputElement>("[data-bulk-group]").forEach(group=>group.onchange=()=>{serviceInputs.filter(service=>service.dataset.serviceGroup===group.dataset.bulkGroup).forEach(service=>service.checked=group.checked);refresh();});
 fromInput.onchange=refresh;toInput.onchange=refresh;
 form.querySelectorAll<HTMLInputElement>("[name=weekdays],[name=sessions],[name=note]").forEach(input=>input.addEventListener("input",()=>{el.querySelector(".dialog-status")!.textContent="";}));
 form.querySelectorAll<HTMLButtonElement>("[data-lock-preset]").forEach(button=>button.onclick=()=>{const preset=lockPreset(button.dataset.lockPreset!);fromInput.value=preset.from;toInput.value=preset.to;refresh();});
 form.onsubmit=e=>e.preventDefault();refresh();
 form.querySelectorAll<HTMLButtonElement>("[data-bulk-action]").forEach(button=>button.onclick=()=>{
 void run(form,async()=>{
 const f=new FormData(form),data=await load(),plan=bulkLockPlan({from:fromInput.value,to:toInput.value,weekdays:f.getAll("weekdays").map(Number),sessions:f.getAll("sessions") as Session[],services:f.getAll("services").map(String),allServices:all.checked,note:String(f.get("note")||"")},data.bookings,ROSTER_SERVICES),locking=button.dataset.bulkAction==="lock";
 const preview=panel("Confirm bulk "+(locking?"lock":"unlock"),`<p class="bulk-preview-summary">${plan.sessionCount} session${plan.sessionCount===1?"":"s"} × ${plan.serviceCount} service${plan.serviceCount===1?"":"s"} will be ${locking?"locked":"unlocked"} · ${plan.bookedDays} ${plan.bookedDays===1?"day already has":"days already have"} bookings (stay booked)</p><p>${plan.dates.length} selected date${plan.dates.length===1?"":"s"} · ${esc(plan.from)} to ${esc(plan.to)} · ${plan.sessions.map(esc).join(", ")}</p>${plan.note&&locking?`<p class="private-lock-note">Private: ${esc(plan.note)}</p>`:""}<p class="muted">${plan.allServices?"All-service scope. Unlock also clears saved service-specific locks in this selection.":"Selected service scope. Broader all-service/team locks can still apply after an unlock."} Existing bookings stay booked. Changes save in batches of up to seven dates.</p><div class="actions"><button type="button" class="primary" data-confirm-bulk>Confirm</button><button type="button" data-cancel-bulk>Cancel</button></div>`);
 preview.querySelector<HTMLButtonElement>("[data-cancel-bulk]")!.onclick=()=>preview.close();
 preview.querySelector<HTMLButtonElement>("[data-confirm-bulk]")!.onclick=()=>void run(preview,async()=>{
 await applyBulkLocks(plan,locking,(done,total)=>{preview.querySelector(".dialog-status")!.textContent="Saving batch "+done+" of "+total+"…";});preview.close();el.close();await renderSchedule();
 });
 });
 });
}
function bindScheduleLocks(state:Roster) {
 root().querySelectorAll<HTMLButtonElement>("[data-lock-cell]").forEach(b=>b.onclick=()=>void scheduleLockPanel([b.dataset.lockCell!],[b.dataset.lockSession as Session],state));
 root().querySelectorAll<HTMLButtonElement>("[data-lock-day]").forEach(b=>b.onclick=()=>bulkLockPanel(b.dataset.lockDay!,b.dataset.lockDay!));
 root().querySelectorAll<HTMLButtonElement>("[data-unlock-date]").forEach(b=>b.onclick=()=>void run(b,async()=>{await setScheduleLocks([b.dataset.unlockDate!],[b.dataset.unlockSession as Session],false,undefined,b.dataset.unlockService||null);await renderSchedule();}));
 root().querySelector<HTMLButtonElement>("#bulk-lock")!.onclick=()=>bulkLockPanel();
}
function previewAutoDay(state:Roster,jobs:Booking[]) {
 const date=chosenDate,plan=autoDayPlan(state,jobs,date,ROSTER_SERVICES);
 const groups=[...new Set(plan.suggestions.map(s=>s.teamId))];
 const el=panel("Auto team-up · "+nice(date),`<p>Review the proposed teams and assignments. Nothing is saved until Apply. Crew size is advisory.</p>${groups.map(id=>{
 const items=plan.suggestions.filter(s=>s.teamId===id),first=items[0];
 return `<section class="auto-day-suggestion"><h3>${esc(first.name)} · ${first.isNew?"New team":"Existing team"}</h3><p>${esc(first.members.map(id=>state.people.find(p=>p.id===id)?.name || id).join(", "))} · Lead: ${esc(state.people.find(p=>p.id===first.lead)?.name || first.lead)}</p><p>${esc(first.vehicle || "Vehicle / equipment to check")}</p>${items.map(item=>`<p>${esc(item.session)} · ${esc(service(item.service)?.name)} · ${esc(jobs.find(j=>j.id===item.jobId)?.customer_name)}${item.warning?`<span class="crew-advisory">Warning: ${esc(item.warning)}</span>`:""}</p>`).join("")}</section>`;
 }).join("") || "<p>No assignments can be suggested.</p>"}${plan.unresolved.length?`<h3>Needs attention</h3><ul>${plan.unresolved.map(item=>`<li>${esc(jobs.find(j=>j.id===item.jobId)?.customer_name)}: ${esc(item.reason)}</li>`).join("")}</ul>`:""}<p class="muted">Existing assigned jobs stay in place. Apply saves the suggested assignments; unresolved jobs stay unassigned.</p><div class="actions"><button type="button" class="primary" data-apply-auto ${plan.suggestions.length?"":"disabled"}>Apply</button><button type="button" data-cancel-auto>Cancel</button></div>`);
 el.querySelector<HTMLButtonElement>("[data-cancel-auto]")!.onclick=()=>el.close();
 let attempted=false;
 el.querySelector<HTMLButtonElement>("[data-apply-auto]")!.onclick=()=>{
 if(attempted)return;
 void run(el,async()=>{
 const [freshState,freshData]=await Promise.all([loadRoster(),load()]);
 if(JSON.stringify(autoDayPlan(freshState,freshData.bookings,date,ROSTER_SERVICES))!==JSON.stringify(plan))throw new Error("The jobs or roster changed. Cancel and generate a fresh preview.");
 attempted=true;let saved=0;const teamIds=new Map<string,string>();
 try {
 for(const item of plan.suggestions) {
 const current=(await load()).bookings.find(j=>j.id===item.jobId);
 if(!current || current.team_id || current.visit_date!==date || ["completed","cancelled"].includes(current.status))throw new Error("A job changed. Reload the board.");
 if(item.isNew) {
 await createJobTeam(current,item.session,item.name,item.vehicle,item.members,item.lead);
 const created=(await load()).bookings.find(j=>j.id===item.jobId)?.team_id;
 if(!created)throw new Error("Could not verify the saved team. Reload the board.");
 teamIds.set(item.teamId,created);
 } else await assignJob(current,teamIds.get(item.teamId)||item.teamId,item.session,item.service);
 saved++;
 }
 el.close();await renderTeamUp();
 } catch(error) {throw new Error(saved+" assignment(s) saved. "+(error as Error).message+" Close and reload before continuing.");}
 });
 };
}
export async function renderTeamUp() {
  try {
    const [state, data] = await Promise.all([loadRoster(), load()]),
      teams = state.daily.filter((t) => t.date === chosenDate);
    skillCatalog = state.skills || [];
    const jobs = data.bookings.filter(b => b.visit_date === chosenDate && b.kind === "booking" && b.status !== "cancelled");
    const nextJobsDate = data.bookings.filter(b => b.kind === 'booking' && b.status !== 'cancelled' && b.visit_date > chosenDate).map(b => b.visit_date).sort()[0];
    const emptyDay = `<p class="empty-day-message">No jobs for this day</p><div class="empty-day-actions"><a class="button new-booking" href="${esc(adminHref('/admin/bookings/new?date='+encodeURIComponent(chosenDate)))}">+ New booking for this day</a><button type="button" id="next-jobs-day" ${nextJobsDate ? '' : 'disabled'}>Next day with jobs →</button></div>${nextJobsDate ? '' : '<p class="muted">No later jobs scheduled.</p>'}`;
    setPhotoRoster(state);
    const planningJob = (b:Booking) => `<div class="planning-job-wrap"><button type="button" draggable="true" class="planning-job service-${esc(service(serviceOf(b,ROSTER_SERVICES)||"")?.division || b.division || "other")} ${b.team_id?"planning-assigned":""}" data-plan-job="${esc(b.id)}"><strong>${esc(service(serviceOf(b,ROSTER_SERVICES)||"")?.name || bookingServiceName(b))}</strong><span>${esc(b.customer_name)}</span><span>${esc(formatAddress(b))}</span><span>${money(b.total)} · ${esc(teams.find(t=>t.team_id===b.team_id)?.name || (b.team_id?"Team off roster":"No team"))}</span><small>${esc(displaySessions(b).join(" + ") || sessionLabel(b))} · ${b.session_length??1} session${(b.session_length??1)===1?"":"s"}</small></button>${teamPhotos(b,state)}${serviceMissing(b,ROSTER_SERVICES)?missingServiceTag(b):""}${!b.team_id && b.status!=="completed"?`<button type="button" class="text-action auto-team-job" data-auto-team="${esc(b.id)}">Auto team-up<span class="sr-only"> for ${esc(b.customer_name)}</span></button>`:""}</div>`;
    const available = state.people.filter((p) =>
      p.active &&
      !state.members.some((m) => m.date === chosenDate && m.person_id === p.id)
    );
    const tile = (p: Person) =>
      `<div class="member-tile"><button type="button" draggable="true" data-move-person="${
        esc(p.id)
      }" aria-label="Move ${esc(p.name)}">${avatar(p, true)}<span>${
        esc(p.name)
      }</span>${p.role === "Lead" ? '<span class="lead-tag">Lead</span>' : ""}${
        !p.active ? '<span class="muted">Off</span>' : ""
      }</button>${
        state.members.some((m) => m.date === chosenDate && m.person_id === p.id)
          ? `<button class="remove-member" data-remove-person="${
            esc(p.id)
          }" aria-label="Remove ${esc(p.name)} from team">×</button>`
          : ""
      }</div>`;
    root().innerHTML =
      `<div class="roster-toolbar"><p>Plan today’s jobs and teams. Drag jobs or people, or tap to move.</p>${dateControls()}<div class="segmented" aria-label="Team-up view"><button data-teamup-view="day" aria-pressed="${teamUpView==='day'}">Day</button><button data-teamup-view="week" aria-pressed="${teamUpView==='week'}">Week</button></div><button id="auto-day-team" ${jobs.length?"":"disabled"}>Auto team-up</button>${!jobs.length?'<span class="muted">No jobs to team up</span>':""}<button id="copy-teams" ${
        teams.length ? 'disabled title="Choose an empty day to copy teams"' : ""
      }>Copy yesterday's teams</button><button id="service-needs-settings">Service needs</button><button class="new-booking" id="add-team">+ Add team</button></div><div class="planning-board team-planning-layout"><div class="teamup-main">${teamUpView==="week"?weekTable(state,data.bookings):teamDayBoard(state,jobs,planningJob,emptyDay)}<div class="team-up-board">${
        teams.map((t, i) => {
          const members = membersOf(state, t);
          return `<section class="daily-team team-tone-${
            i % 2
          }" data-team-card="${esc(t.team_id)}" data-drop-team="${
            esc(t.team_id)
          }"><header><h2>${esc(t.name)}</h2><span>${
            esc(t.vehicle || "No vehicle")
          }</span></header><div class="daily-team-body">${
            members.map(tile).join("")
          }<div class="drop-person">Drop a person here · tap a person to move</div><label class="field">Lead for ${
            esc(t.name)
          }<select data-lead-team="${
            esc(t.team_id)
          }"><option value="">Choose lead</option>${
            members.filter((p) => p.active && p.role === "Lead").map((p) =>
              `<option value="${esc(p.id)}" ${
                p.id === t.lead_id ? "selected" : ""
              }>${esc(p.name)}</option>`
            ).join("")
          }</select></label><h3 class="eyebrow">Can do today</h3><div class="skill-list">${
            teamServices(state, t).filter(id => missingNeeds(state, id, members).length === 0).map(id => `<span class="skill service-${esc(service(id)?.division || "other")}">${esc(service(id)?.name || id)}</span>`).join("") ||
            '<span class="muted">Add people with verified skills</span>'
          }</div><div class="team-meta"><span>${
            data.bookings.filter((b) =>
              b.kind === "booking" && b.status !== "cancelled" &&
              b.visit_date === chosenDate && b.team_id === t.team_id
            ).length
          } jobs booked today</span><span>Max: 3 sessions per day</span></div><div class="actions"><button data-edit-team="${
            esc(t.team_id)
          }">Edit team</button><button class="danger" data-remove-team="${
            esc(t.team_id)
          }">Remove team</button></div></div></section>`;
        }).join("")
      }</div></div><aside class="not-in-team" aria-label="Available people" data-drop-team=""><div class="section-head"><h2>Not in a team</h2><span>${available.length} available</span></div>${
        available.map(tile).join("") ||
        '<p class="muted">Everyone active is in a team.</p>'
      }<p class="off-today">Off: ${
        state.people.filter((p) => !p.active).map((p) => esc(p.name)).join(
          ", ",
        ) || "None"
      }</p></aside></div><p class="roster-help">Teams are saved per date. Copy yesterday onto an empty day; jobs and session blocks are not copied.</p>`;
    root().querySelectorAll<HTMLButtonElement>("[data-plan-job]").forEach(b => {
      b.onclick = () => { const job=jobs.find(j => j.id === b.dataset.planJob)!; if (!job.team_id && job.status !== "completed") void jobTeamEditor(chosenDate,state,job); else void assignmentPanel(job); };
      b.ondragstart = e => { e.dataTransfer?.setData("application/x-livo-job", b.dataset.planJob!); if (e.dataTransfer) e.dataTransfer.effectAllowed = "move"; };
    });
    root().querySelectorAll<HTMLButtonElement>("[data-auto-team]").forEach(b => b.onclick = () => void jobTeamEditor(chosenDate,state,jobs.find(j => j.id === b.dataset.autoTeam),true));
    document.getElementById("auto-day-team")!.onclick=()=>previewAutoDay(state,data.bookings);
    root().querySelectorAll<HTMLButtonElement>("[data-teamup-view]").forEach(button=>button.onclick=()=>{teamUpView=button.dataset.teamupView!;void renderTeamUp();});
    document.getElementById("service-needs-settings")!.onclick = () => serviceNeedsSettings(state);
    bindDate(renderTeamUp);
    const nextJobsButton=root().querySelector<HTMLButtonElement>('#next-jobs-day');
    if (nextJobsButton && nextJobsDate) nextJobsButton.onclick=()=>{chosenDate=nextJobsDate;void renderTeamUp();};
    document.getElementById("add-team")!.onclick = () =>
      teamEditor(chosenDate, state);
    document.getElementById("copy-teams")!.onclick = (e) =>
      void run(e.currentTarget as HTMLElement, async () => {
        await copyYesterday(chosenDate);
        await renderTeamUp();
      });
    root().querySelectorAll<HTMLButtonElement>("[data-edit-team]").forEach(
      (b) =>
        b.onclick = () =>
          teamEditor(
            chosenDate,
            state,
            teams.find((t) => t.team_id === b.dataset.editTeam),
          ),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-remove-team]").forEach(
      (b) =>
        b.onclick = () => {
          const t = teams.find((t) => t.team_id === b.dataset.removeTeam)!;
          const el = panel(
            `Remove ${t.name}?`,
            '<p>People return to Not in a team. Unassign jobs first.</p><form><button class="danger">Remove team</button></form>',
          );
          const f = el.querySelector("form")!;
          f.onsubmit = (e) => {
            e.preventDefault();
            void run(f, async () => {
              await removeDailyTeam(chosenDate, t.team_id);
              el.close();
              await renderTeamUp();
            });
          };
        },
    );
    root().querySelectorAll<HTMLButtonElement>("[data-move-person]").forEach(
      (b) => {
        b.onclick = () =>
          movePanel(
            state.people.find((p) => p.id === b.dataset.movePerson)!,
            state,
          );
        b.ondragstart = (e) => {
          e.dataTransfer?.setData("text/plain", b.dataset.movePerson!);
          if (e.dataTransfer) e.dataTransfer.effectAllowed = "move";
        };
      },
    );
    root().querySelectorAll<HTMLButtonElement>("[data-remove-person]").forEach(
      (b) =>
        b.onclick = () =>
          void run(b, async () => {
            await movePerson(chosenDate, b.dataset.removePerson!, null);
            await renderTeamUp();
          }),
    );
    root().querySelectorAll<HTMLSelectElement>("[data-lead-team]").forEach(
      (s) =>
        s.onchange = () =>
          void run(s.parentElement!, async () => {
            await setLead(chosenDate, s.dataset.leadTeam!, s.value || null);
            await renderTeamUp();
          }),
    );
    root().querySelectorAll<HTMLElement>("[data-drop-team]").forEach((zone) => {
      zone.ondragover = (e) => {
        e.preventDefault();
        zone.classList.add("drag-over");
      };
      zone.ondragleave = () => zone.classList.remove("drag-over");
      zone.ondrop = (e) => {
        e.preventDefault();
        zone.classList.remove("drag-over");
        const jobId = e.dataTransfer?.getData("application/x-livo-job");
        if (jobId) {
          const job = jobs.find(j => j.id === jobId), target = teams.find(t => t.team_id === zone.dataset.dropTeam);
          if (!job) return;
          if (!target) { feedback().textContent = "Drop jobs onto a team card."; feedback().className = "error"; return; }
          const session = sessionOf(job), svc = serviceOf(job, ROSTER_SERVICES);
          if (!session) { void assignmentPanel(job, target.team_id); return; }
          const why = assignmentReason(state, target, session, svc, data.bookings, job.id);
          if (why) { feedback().textContent = why; feedback().className = "error"; return; }
          if (crewWarning(state,svc,membersOf(state,target))) { void assignmentPanel(job,target.team_id,session); return; }
          void run(zone, async () => { await assignJob(job, target.team_id, session, svc); await renderTeamUp(); }); return;
        }
        const id = e.dataTransfer?.getData("text/plain");
        if (id && state.people.some((p) => p.id === id)) {
          void run(zone, async () => {
            await movePerson(chosenDate, id, zone.dataset.dropTeam || null);
            await renderTeamUp();
          });
        }
      };
    });
  } catch (e) {
    fail(e);
  }
}
function jobCard(job: Booking) {
  const id = serviceOf(job, ROSTER_SERVICES), svc = service(id || "");
  const span = displaySessions(job);
  return `<button class="schedule-job service-${
    esc(svc?.division || "other")
  }" data-assign-job="${esc(job.id)}"><strong>${
    esc(svc?.name || bookingServiceName(job))
  }</strong><span>${esc(job.customer_name)}</span><small>${
    esc(job.city || city(job.address) || "Area not provided")
  }</small><span class="job-span-label">${
    oldEvening(job) ? "Evening (old)" : span.join(" + ")
  }${
    !oldEvening(job) ? ` · ${job.session_length ?? 1} session${(job.session_length??1)===1?"":"s"}` : ""
  }</span></button>${teamPhotos(job)}${missingServiceTag(job)}`;
}
function sessionCell(
  date: string,
  state: Roster,
  jobs: Booking[],
  team: DailyTeam,
  session: Session,
) {
  const booked = jobs.filter(b=>b.kind==="booking" && b.status!=="cancelled" && b.visit_date===date && b.team_id===team.team_id && displaySessions(b).includes(session)),
    blocked = teamBlocked(state, date, team.team_id, session);
  const global = state.blocks.some((b) =>
    b.date === date && b.session === session && b.team_id === null && !b.service_id && b.blocked
  );
  return `<div class="team-session-cell ${
    blocked
      ? "session-blocked"
      : booked.length
      ? "session-full"
      : "session-open"
  }" data-session="${session}"><h4 class="cell-session">${session}<small>${
    SESSION_HOURS[session]
  }</small></h4>${
    !booked.length
      ? `<p class="session-status">${blocked ? "Blocked" : "Open"}</p>`
      : ""
  }<small class="slot-meta">${booked.length ? "Occupied" : "0 of 1 booked"}${
    blocked && booked.length ? " · Blocked" : ""
  }</small>${!booked.length?teamPhotos({visit_date:date,team_id:team.team_id,customer_name:team.name} as Booking,state):""}${
    session === "Midday"
      ? `<div class="crew-lunch"><strong>Crew lunch · 30 min</strong><span>${
        lunchLabel(team.lunch_start || "12:00")
      }</span><button type="button" class="text-action" data-edit-lunch="${
        esc(team.team_id)
      }" data-day="${date}">Move lunch</button></div>`
      : ""
  }<div class="session-actions"><button ${lockDatePast(date)?"disabled":""} class="text-action" data-cell-block="${
    esc(global ? "all" : team.team_id)
  }" data-day="${date}" data-session="${session}" data-blocked="${blocked}">${
    blocked ? (global ? "Unblock for all teams" : "Unblock") : "Block"
  }</button><button ${lockDatePast(date)?"disabled":""} class="text-action" data-cell-note="${
    esc(team.team_id)
  }" data-day="${date}" data-session="${session}">Note</button>${
    !blocked && !booked.length
      ? `<button class="text-action" data-pick-job="${
        esc(team.team_id)
      }" data-day="${date}" data-session="${session}">Assign job</button>`
      : ""
  }</div></div>`;
}
function dayGrid(date: string, state: Roster, jobs: Booking[]) {
  const teams = state.daily.filter((t) => t.date === date);
  return `<section class="roster-day" data-schedule-day="${date}"><div class="section-head"><h2>${
    nice(date)
  } · ${teams.length} team${teams.length===1?"":"s"} working</h2><button ${lockDatePast(date)?"disabled":""} data-global-block="${date}">Block for all teams</button></div><div class="team-schedule-grid"><div class="team-session-head"><span>Team</span>${
    SESSIONS.map((s) =>
      `<div><strong>${s}</strong><small>${SESSION_HOURS[s]}</small></div>`
    ).join("")
  }</div>${
    teams.map((t) => {
      const assigned = jobs.filter((j) =>
        j.visit_date === date && j.team_id === t.team_id &&
        displaySessions(j).length > 0
      );
      const rendered=new Set<string>();
      const used = new Set<Session>();
      let cells = "";
      for (const current of SESSIONS) {
        if (used.has(current)) continue;
        const starts = assigned.filter((j) => displaySessions(j)[0] === current),
          span = starts.length ? displaySessions(starts[0]) : [current];
        span.forEach((s) => used.add(s));
        const shown = starts.filter((j) =>
          matchesServiceFilter(j,serviceFilter,ROSTER_SERVICES)
        );
        shown.forEach(job=>rendered.add(job.id));
        cells += `<div class="session-group ${
          starts.length
            ? "has-job service-" +
              esc(
                service(serviceOf(starts[0], ROSTER_SERVICES) || "")
                  ?.division || "other",
              )
            : ""
        }" data-span="${span.length}" style="grid-column:${
          SESSIONS.indexOf(current) + 2
        } / span ${span.length};--span:${span.length}">${
          shown.map(jobCard).join("")
        }${
          starts.length && !shown.length
            ? '<p class="filtered-job">Job in another service</p>'
            : ""
        }${
          span.map((s) => sessionCell(date, state, jobs, t, s)).join("")
        }</div>`;
      }
      const unshown=assigned.filter(job=>!rendered.has(job.id) && matchesServiceFilter(job,serviceFilter,ROSTER_SERVICES));
      if(unshown.length)cells+=`<div class="historical-overlap"><p>Review overlapping assignments</p>${unshown.map(jobCard).join("")}</div>`;
      const usedCount = SESSIONS.filter((s) =>
        teamJobs(jobs, date, t.team_id, s).length > 0
      ).length;
      return `<article class="team-session-row" data-schedule-team="${
        esc(t.team_id)
      }"><div class="schedule-team-label"><h3>${
        esc(t.name)
      }</h3><div class="member-photos">${
        teamPhotos({visit_date:date,team_id:t.team_id,customer_name:t.name} as Booking,state)
      }</div><p>${esc(t.vehicle || "No vehicle")} · ${
        esc(
          membersOf(state, t).map((p) =>
            p.name + (p.id === t.lead_id ? " (lead)" : "") +
            (p.active ? "" : " (off)")
          ).join(", "),
        )
      }</p><p>${usedCount} of 3 sessions used</p><button ${lockDatePast(date)?"disabled":""} data-team-day-block="${
        esc(t.team_id)
      }" data-day="${date}">Block day</button></div>${cells}</article>`;
    }).join("") ||
    `<p class="empty">No teams set for this day. <a href="${
      esc(adminHref("/admin/team-up?date=" + date))
    }">Set up teams</a></p>`
  }</div></section>`;
}
function serviceLengthControls(state: Roster) {
  return `<details class="service-length-settings panel"><summary>Service lengths</summary><p class="muted">Default: one session. Changes update pending future jobs and are refused if they would overlap or no longer fit.</p><div class="service-length-grid">${
    ROSTER_SERVICES.map((s) =>
      `<form data-length-service="${esc(s.id)}"><label class="field">${
        esc(s.name)
      }<select name="length">${
        [1, 2, 3].map((n) =>
          `<option value="${n}" ${
            serviceLength(state, s.id) === n ? "selected" : ""
          }>${n} session${n === 1 ? "" : "s"}</option>`
        ).join("")
      }</select></label><button type="submit">Save length</button></form>`
    ).join("")
  }</div></details>`;
}
export async function renderSchedule() {
  try {
    const [state, data] = await Promise.all([loadRoster(), load()]);
    setPhotoRoster(state);
    const week = scheduleView === "week", month=scheduleView==="month",
      first = week ? monday(chosenDate) : chosenDate,
      dates = month ? monthDates(chosenDate) : Array.from(
        { length: week ? 7 : 1 },
        (_, i) => datePlus(first, i),
      );
    const jobs = data.bookings.filter((b) =>
        b.kind === "booking" && b.status !== "cancelled"
      ),
      visible = jobs.filter((b) =>
        dates.includes(b.visit_date) &&
        matchesServiceFilter(b,serviceFilter,ROSTER_SERVICES)
      ),
      needs = visible.filter((b) => !displaySessions(b).length && !oldEvening(b)),
      legacy = visible.filter(oldEvening),
      noTeam = visible.filter((b) => displaySessions(b).length && (!b.team_id || !state.daily.some(t=>t.date===b.visit_date && t.team_id===b.team_id)));
    const queue = (label: string, items: Booking[], cls: string) =>
      `<section class="schedule-queue ${cls}"><h2>${label} · ${items.length}</h2>${
        items.length
          ? items.map((b) =>
            `<div><span>${esc(bookingServiceName(b))} · ${
              esc(b.customer_name)
            } · ${esc(b.visit_date)}${
              oldEvening(b)
                ? " · Evening (old)"
                : displaySessions(b).length
                ? " · " + displaySessions(b).join(" + ")
                : ""
            }</span>${missingServiceTag(b)}<button class="text-action" data-assign-job="${
              esc(b.id)
            }">${
              label === "Needs a time" ? "Pick session" : "Assign"
            }</button></div>`
          ).join("")
          : "<p>All clear</p>"
      }</section>`;
    root().innerHTML =
      `<div class="roster-toolbar schedule-controls"><div class="segmented" aria-label="Schedule view"><button data-schedule-view="day" aria-pressed="${scheduleView==='day'}">Day</button><button data-schedule-view="week" aria-pressed="${week}" ${
        ""
      }>Week</button><button data-schedule-view="month" aria-pressed="${month}">Month</button></div>${dateControls()}<label class="service-filter">Service<select id="roster-service-filter"><option value="">All services</option>${
        ROSTER_SERVICES.map((s) =>
          `<option value="${esc(s.id)}" ${
            serviceFilter === s.id ? "selected" : ""
          }>${esc(s.name)}</option>`
        ).join("")
      }</select></label><button class="primary" id="bulk-lock">Bulk lock</button></div><div class="schedule-queues">${
        queue("Needs a time", needs, "needs-time")
      }${queue("No team", noTeam, "no-team")}</div>${
        legacy.length ? queue("Evening (old)", legacy, "legacy-evening") : ""
      }${serviceLengthControls(state)}${
        month ? monthBoard(state,jobs.filter(b=>matchesServiceFilter(b,serviceFilter,ROSTER_SERVICES))) : week ? weekTable(state,jobs.filter(b=>matchesServiceFilter(b,serviceFilter,ROSTER_SERVICES))) : dates.map((date) => dayGrid(date, state, jobs)).join("")
      }<div class="service-legend">${
        [...new Set(ROSTER_SERVICES.map((s) => s.division))].map((d) =>
          `<span class="skill service-${esc(d)}">${
            esc(ROSTER_SERVICES.find((s) => s.division === d)!.division_name)
          }</span>`
        ).join("")
      }</div>`;
    bindDate(renderSchedule);
    bindScheduleLocks(state);
    root().querySelectorAll<HTMLButtonElement>("[data-month-day]").forEach(button=>button.onclick=()=>{chosenDate=button.dataset.monthDay!;scheduleView="day";void renderSchedule();});
    root().querySelectorAll<HTMLFormElement>("[data-length-service]").forEach(
      (form) =>
        form.onsubmit = (e) => {
          e.preventDefault();
          void run(form, async () => {
            await saveServiceLength(
              form.dataset.lengthService!,
              Number(new FormData(form).get("length")),
            );
            await renderSchedule();
          });
        },
    );
    root().querySelectorAll<HTMLButtonElement>("[data-edit-lunch]").forEach(
      (button) =>
        button.onclick = () => {
          const daily = state.daily.find((d) =>
            d.date === button.dataset.day &&
            d.team_id === button.dataset.editLunch
          )!;
          const el = panel(
              "Move crew lunch",
              `<form><label class="field">Lunch start<input type="time" name="start" min="12:00" max="12:30" step="60" required value="${
                (daily.lunch_start || "12:00").slice(0, 5)
              }"/></label><p class="muted">30 minutes, entirely within 12:00–1:00. Lunch remains inside Midday.</p><button class="primary">Save lunch</button></form>`,
            ),
            form = el.querySelector("form")!;
          form.onsubmit = (e) => {
            e.preventDefault();
            void run(form, async () => {
              await saveLunch(
                button.dataset.day!,
                button.dataset.editLunch!,
                String(new FormData(form).get("start")),
              );
              el.close();
              await renderSchedule();
            });
          };
        },
    );
    root().querySelectorAll<HTMLButtonElement>("[data-schedule-view]").forEach(
      (b) =>
        b.onclick = () => {
          scheduleView = b.dataset.scheduleView!;
          void renderSchedule();
        },
    );
    document.getElementById("roster-service-filter")!.onchange = (e) => {
      serviceFilter = (e.target as HTMLSelectElement).value;
      void renderSchedule();
    };
    root().querySelectorAll<HTMLButtonElement>("[data-assign-job]").forEach(
      (b) =>
        b.onclick = () =>
          assignmentPanel(
            data.bookings.find((j) => j.id === b.dataset.assignJob)!,
          ),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-cell-block]").forEach(
      (b) =>
        b.onclick = () =>
          void run(b, async () => {
            await setBlocks(
              b.dataset.day!,
              b.dataset.cellBlock === "all" ? null : b.dataset.cellBlock!,
              [b.dataset.session as Session],
              b.dataset.blocked !== "true",
            );
            await renderSchedule();
          }),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-team-day-block]").forEach(
      (b) =>
        b.onclick = () =>
          void run(b, async () => {
            await setBlocks(b.dataset.day!, b.dataset.teamDayBlock!, [
              ...SESSIONS,
            ], true);
            await renderSchedule();
          }),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-global-block]").forEach(
      (b) => b.onclick = () => blockPanel(b.dataset.globalBlock!, state),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-cell-note]").forEach(
      (b) =>
        b.onclick = () =>
          notePanel(
            b.dataset.day!,
            b.dataset.cellNote!,
            b.dataset.session as Session,
            state,
          ),
    );
    root().querySelectorAll<HTMLButtonElement>("[data-pick-job]").forEach((b) =>
      b.onclick = () => {
        const candidates = jobs.filter((j) => j.visit_date === b.dataset.day),
          el = panel(
            "Choose job",
            `<form><label class="field">Job<select name="job" required><option value="">Choose a booking</option>${
              candidates.filter((j) => {
                const t = state.daily.find((t) =>
                  t.date === j.visit_date && t.team_id === b.dataset.pickJob
                )!;
                return eligibleTeam(
                  state,
                  t,
                  b.dataset.session as Session,
                  serviceOf(j, ROSTER_SERVICES),
                  jobs,
                  j.id,
                );
              }).map((j) =>
                `<option value="${esc(j.id)}">${esc(bookingServiceName(j))} · ${
                  esc(j.customer_name)
                }</option>`
              ).join("")
            }</select></label><button class="primary">Continue</button></form>`,
          ),
          f = el.querySelector("form")!;
        f.onsubmit = (e) => {
          e.preventDefault();
          const job = candidates.find((j) =>
            j.id === new FormData(f).get("job")
          )!;
          el.close();
          void assignmentPanel(
            job,
            b.dataset.pickJob,
            b.dataset.session as Session,
          );
        };
      }
    );
  } catch (e) {
    fail(e);
  }
}
function blockPanel(date: string, state: Roster) {
  const el = panel(
      `All teams · ${nice(date)}`,
      `<form><fieldset><legend>Sessions</legend>${
        SESSIONS.map((s) =>
          `<label class="check"><input name="sessions" type="checkbox" value="${s}" checked/>${s}</label>`
        ).join("")
      }</fieldset><label class="field">Action<select name="action"><option value="block">Block</option><option value="unblock">Unblock</option></select></label><p class="muted">Applies to every team, including teams added later. Existing jobs remain on the schedule.</p><button class="primary">Save blocks</button></form>`,
    ),
    f = el.querySelector("form")!;
  f.onsubmit = (e) => {
    e.preventDefault();
    void run(f, async () => {
      const d = new FormData(f), sessions = d.getAll("sessions") as Session[];
      if (!sessions.length) throw new Error("Choose at least one session.");
      await setBlocks(date, null, sessions, d.get("action") === "block");
      el.close();
      await renderSchedule();
    });
  };
}
function notePanel(
  date: string,
  team: string,
  session: Session,
  state: Roster,
) {
  const current = state.blocks.find((b) =>
      b.date === date && b.team_id === team && b.session === session
    ),
    global = state.blocks.find((b) =>
      b.date === date && b.team_id === null && !b.service_id && b.session === session
    );
  const el = panel(
      `${session} · internal note`,
      `${
        global?.internal_note
          ? `<p>All teams: ${esc(global.internal_note)}</p>`
          : ""
      }<form><label class="field">Internal note<textarea name="note" maxlength="50000">${
        esc(current?.internal_note)
      }</textarea></label><button class="primary">Save note</button></form>`,
    ),
    f = el.querySelector("form")!;
  f.onsubmit = (e) => {
    e.preventDefault();
    void run(f, async () => {
      await setBlocks(
        date,
        team,
        [session],
        current?.blocked || false,
        String(new FormData(f).get("note")),
      );
      el.close();
      await renderSchedule();
    });
  };
}
async function assignmentPanel(
  job: Booking,
  preferredTeam?: string,
  preferredSession?: Session,
) {
  try {
    const [state, data] = await Promise.all([loadRoster(), load()]);
    setPhotoRoster(state);
    job = data.bookings.find((j) => j.id === job.id) || job;
    const resolved = serviceOf(job, ROSTER_SERVICES);
    const el = panel(
        "Assign team + session",
        `<p>${esc(bookingServiceName(job))} · ${esc(job.customer_name)} · ${
          nice(job.visit_date)
        }</p><p><a href="${
          esc(
            adminHref(
              "/admin/bookings/detail?id=" + encodeURIComponent(job.id),
            ),
          )
        }">Open booking</a></p><form><label class="field">Service<select name="service" ${
          resolved ? "disabled" : ""
        }><option value="">Review service</option>${
          ROSTER_SERVICES.map((s) =>
            `<option value="${esc(s.id)}" ${
              resolved === s.id ? "selected" : ""
            }>${esc(s.name)}</option>`
          ).join("")
        }</select></label>${
          !resolved
            ? '<p class="muted">This legacy booking needs a service review before a qualified team can be chosen.</p>'
            : ""
        }<label class="field">Session<select name="session"><option value="">Needs a time</option>${
          SESSIONS.map((s) =>
            `<option ${
              s === (preferredSession || sessionOf(job)) ? "selected" : ""
            }>${s}</option>`
          ).join("")
        }</select></label><p class="assignment-length muted"></p><label class="field">Team<select name="team"></select></label><p class="assignment-crew-warning" role="status"></p><div class="assignment-reasons" role="status"></div><p class="muted">Only qualified teams with an active Lead and capacity are offered. The crew lead follows the selected team's daily Lead.</p><button class="primary">Save assignment</button></form>`,
      ),
      f = el.querySelector("form")!,
      team = f.elements.namedItem("team") as HTMLSelectElement,
      session = f.elements.namedItem("session") as HTMLSelectElement,
      svc = f.elements.namedItem("service") as HTMLSelectElement;
    const refreshCrew = () => {
      const selectedTeam=state.daily.find(t=>t.date===job.visit_date && t.team_id===team.value);
      const warning=selectedTeam?crewWarning(state,svc.value,membersOf(state,selectedTeam)):'';
      f.querySelector(".assignment-crew-warning")!.textContent=warning;
      f.querySelector<HTMLButtonElement>("button.primary")!.textContent=warning?"Assign anyway":"Save assignment";
    };
    const refresh = () => {
      const length = serviceLength(state, svc.value);
      for (const option of [...session.options]) {
        if (option.value) {
          option.disabled =
            SESSIONS.indexOf(option.value as Session) + length > 3;
        }
      }
      if (session.selectedOptions[0]?.disabled) session.value = "";
      const description = f.querySelector(".assignment-length")!;
      description.textContent =
        `${length} session${length===1?"":"s"}, consecutive. Lunch stays in Midday.`;
      const previous = team.value || preferredTeam || job.team_id;
      team.innerHTML = '<option value="">No team</option>' +
        state.daily.filter((t) =>
          t.date === job.visit_date && session.value &&
          eligibleTeam(
            state,
            t,
            session.value as Session,
            svc.value,
            data.bookings,
            job.id,
          )
        ).map((t) =>
          `<option value="${esc(t.team_id)}" ${
            t.team_id === previous ? "selected" : ""
          }>${esc(t.name)} · ${esc(t.vehicle)}</option>`
        ).join("");
      team.disabled = !session.value;
      refreshCrew();
      f.querySelector(".assignment-reasons")!.innerHTML = state.daily.filter(t => t.date === job.visit_date).map(t => { const why = session.value ? assignmentReason(state, t, session.value as Session, svc.value, data.bookings, job.id) : "Pick a session to check availability."; return why ? `<p><strong>${esc(t.name)}:</strong> ${esc(why)}</p>` : ""; }).join("");
    };
    team.onchange = refreshCrew;
    session.onchange = refresh;
    svc.onchange = refresh;
    refresh();
    f.onsubmit = (e) => {
      e.preventDefault();
      void run(f, async () => {
        await assignJob(
          job,
          team.value || null,
          session.value as Session || null,
          svc.value || null,
        );
        el.close();
        if (document.body.dataset.page === "schedule") await renderSchedule();
        else if (document.body.dataset.page === "team-up") await renderTeamUp();
        else {
          // Reload the booking form and crew preview recipient after lead sync.
          location.reload();
        }
      });
    };
  } catch (e) {
    fail(e);
  }
}
export function attachTeamAssignment(job: Booking) {
  if (job.kind !== "booking" || job.status === "cancelled") return;
  const section = document.createElement("section");
  section.className = "crew-text-section";
  section.innerHTML = `<h3>Team + session</h3><p id="booking-team-summary">${
    job.team_id ? "Team assigned" : "No team"
  } · ${
    sessionLabel(job)
  }</p><button type="button">Assign team + session</button><p class="muted">Save booking changes before assigning. Changing the visit date clears the team assignment. Assigned jobs use the daily team's Lead.</p>`;
  document.getElementById("booking-form")!.after(section);
  section.querySelector("button")!.onclick = () => void assignmentPanel(job);
}

function skillSettings(state: Roster) {
  const el = panel('Skill settings', `<p>Rename a skill or add one and choose the services it covers. Driver is a vehicle skill.</p><div class="skill-settings-list">${(state.skills || []).map(s => `<button type="button" data-edit-skill="${esc(s.id)}">${esc(s.name)}</button>`).join('')}</div><button type="button" data-add-skill>+ Add skill</button>`);
  const edit = (existing?: Skill) => {
    const current = existing || {id:crypto.randomUUID(),name:'',services:[]};
    const editor = panel(existing ? 'Edit skill' : 'Add skill', `<form><label class="field">Name<input name="name" required maxlength="120" value="${esc(current.name)}"/></label>${current.id === 'driver' ? '<p>Can drive company vehicles. Does not cover services.</p>' : `<fieldset class="skill-checkboxes"><legend>Services covered</legend>${ROSTER_SERVICES.map(s => `<label class="check"><input name="services" type="checkbox" value="${esc(s.id)}" ${current.services.includes(s.id) ? 'checked' : ''}/>${esc(s.name)}</label>`).join('')}</fieldset>`}<button class="primary">Save skill</button></form>`);
    const form = editor.querySelector('form')!;
    form.onsubmit = e => {e.preventDefault(); void run(form, async () => {const f = new FormData(form); await saveSkill(current.id, String(f.get('name')), f.getAll('services').map(String)); editor.close(); el.close(); await renderPeople();});};
  };
  el.querySelectorAll<HTMLButtonElement>('[data-edit-skill]').forEach(b => b.onclick = () => edit(state.skills?.find(s => s.id === b.dataset.editSkill)));
  el.querySelector<HTMLButtonElement>('[data-add-skill]')!.onclick = () => edit();
}

function serviceNeedsSettings(state: Roster) {
  const el = panel('Service needs', `<form><label class="field">Service<select name="service">${ROSTER_SERVICES.map(s => `<option value="${esc(s.id)}">${esc(s.name)}</option>`).join('')}</select></label><label class="field">Recommended crew size<input name="crew" type="number" min="1" max="50" required/></label><fieldset class="skill-checkboxes"><legend>Required skills (all must be covered)</legend>${(state.skills || []).map(s => `<label class="check"><input name="required" type="checkbox" value="${esc(s.id)}"/>${esc(s.name)}</label>`).join('')}</fieldset><label class="field">Vehicle / equipment notes<textarea name="notes" maxlength="2000"></textarea></label><p class="muted">Notes guide planning; equipment availability is checked by the admin. Skill changes are refused if they would invalidate future assigned jobs. Crew size is advisory.</p><button class="primary">Save service needs</button></form>`);
  const form=el.querySelector('form')!, service=form.elements.namedItem('service') as HTMLSelectElement;
  const fill=()=>{const needs=needsOf(state,service.value); (form.elements.namedItem('crew') as HTMLInputElement).value=String(needs.crew_size);(form.elements.namedItem('notes') as HTMLTextAreaElement).value=needs.equipment_notes;form.querySelectorAll<HTMLInputElement>('[name=required]').forEach(c=>c.checked=needs.required_skills.includes(c.value));};
  service.onchange=fill;fill();
  form.onsubmit=e=>{e.preventDefault();void run(form,async()=>{const f=new FormData(form);await saveServiceNeeds(service.value,{crew_size:Number(f.get('crew')),required_skills:f.getAll('required').map(String),equipment_notes:String(f.get('notes'))});el.close();await renderTeamUp();});};
}
async function jobTeamEditor(date: string, state: Roster, preferred?: Booking, automatic=false) {
  try {
    const data=await load(), jobs=data.bookings.filter(b=>b.visit_date===date && b.kind==='booking' && !['cancelled','completed'].includes(b.status) && !b.team_id);
    const available=state.people.filter(p=>p.active && !state.members.some(m=>m.date===date && m.person_id===p.id));
    const el=panel('Team for a job',`<form><label class="field">For job<select name="job" required><option value="">Choose an unassigned job</option>${jobs.map(b=>`<option value="${esc(b.id)}" ${preferred?.id===b.id?'selected':''}>${esc(sessionLabel(b))} · ${esc(service(serviceOf(b,ROSTER_SERVICES)||'')?.name || bookingServiceName(b))} · ${esc(b.customer_name.trim().split(/\s+/)[0])}</option>`).join('')}</select></label>${!jobs.length?'<p>No unassigned jobs for this date.</p>':''}<div class="job-needs" aria-live="polite"></div><button type="button" data-auto-pick>Auto team-up</button><p class="auto-team-status" role="status"></p><label class="field">Team name<input name="name" required maxlength="80"/></label><label class="field">Vehicle<input name="vehicle" maxlength="120"/></label><label class="field">Starting session<select name="session" required><option value="">Pick a session</option>${SESSIONS.map(s=>`<option value="${s}">${s} · ${SESSION_HOURS[s]}</option>`).join('')}</select></label><fieldset class="team-members"><legend>Available people for ${esc(nice(date))}</legend>${available.map(p=>`<label class="member-choice"><input type="checkbox" name="members" value="${esc(p.id)}"/>${avatar(p,true)}<span>${esc(p.name)}${p.role==='Lead'?' · Lead':''}<small>${p.skills.map(id=>esc(state.skills?.find(s=>s.id===id)?.name || id)).join(' · ') || 'No verified skills'}</small></span></label>`).join('') || '<p>No active people outside teams for this date.</p>'}</fieldset><label class="field">Lead<select name="lead" required><option value="">Choose lead</option></select></label><p class="muted">The team and job assignment save together. Review the suggestion before saving.</p><button class="primary" data-save-job-team>Create team & assign job</button></form>`);
    const form=el.querySelector('form')!, jobSelect=form.elements.namedItem('job') as HTMLSelectElement, session=form.elements.namedItem('session') as HTMLSelectElement, lead=form.elements.namedItem('lead') as HTMLSelectElement;
    const current=()=>jobs.find(b=>b.id===jobSelect.value);
    const selected=()=>available.filter(p=>new FormData(form).getAll('members').includes(p.id));
    const refresh=()=>{
      const job=current(), svc=job?serviceOf(job,ROSTER_SERVICES):null, people=selected(), previous=lead.value;
      lead.innerHTML='<option value="">Choose lead</option>'+people.filter(p=>p.role==='Lead').map(p=>`<option value="${esc(p.id)}" ${p.id===previous?'selected':''}>${esc(p.name)}</option>`).join('');
      const needs=needsOf(state,svc), tags=new Set(people.flatMap(p=>p.skills)), shortage=Math.max(0,needs.crew_size-people.length), hasLead=people.some(p=>p.id===lead.value && p.role==='Lead');
      const length=serviceLength(state,svc);
      for(const option of [...session.options]) if(option.value) option.disabled=SESSIONS.indexOf(option.value as Session)+length>3 || SESSIONS.slice(SESSIONS.indexOf(option.value as Session),SESSIONS.indexOf(option.value as Session)+length).some(s=>state.blocks.some(b=>b.date===date && b.team_id===null && b.session===s && b.blocked && (!b.service_id || b.service_id===svc)));
      if(session.selectedOptions[0]?.disabled)session.value='';
      form.querySelector('.job-needs')!.innerHTML=!job?'<p>Choose a job to see its needs.</p>':!svc?'<p class="error">Review this booking’s service before creating a team.</p>':`<h3>Job needs</h3><p>${esc(service(svc)?.name)} · ${length} session${length===1?"":"s"} · ${esc(job.city||city(job.address)||'Area not provided')}</p><ul><li>${shortage?'Warning: '+esc(crewWarning(state,svc,people)):'✓ Recommended crew size met'} (${people.length} / ${needs.crew_size})</li>${needs.required_skills.map(id=>`<li>${tags.has(id)?'✓':'✗'} ${esc(state.skills?.find(s=>s.id===id)?.name||id)} ${tags.has(id)?'met':'missing'}</li>`).join('')}<li>${hasLead?'✓ Active Lead selected':'✗ Active Lead must be selected'}</li></ul><p><strong>Vehicle / equipment:</strong> ${esc(needs.equipment_notes||'No notes')} <small>(admin check)</small></p>`;
      const serviceCovered=!!svc && people.some(p=>p.skills.some(id=>state.skills?.find(s=>s.id===id)?.services.includes(svc)));
      if(job && svc && !serviceCovered) form.querySelector('.job-needs')!.insertAdjacentHTML('beforeend','<p>✗ Service coverage missing</p>');
      (form.querySelector('[data-auto-pick]') as HTMLButtonElement).disabled=!svc;
      (form.querySelector('[data-save-job-team]') as HTMLButtonElement).textContent=shortage?'Assign anyway':'Create team & assign job';
      (form.querySelector('[data-save-job-team]') as HTMLButtonElement).disabled=!svc || missingNeeds(state,svc,people).length>0 || !hasLead || !session.value || !serviceCovered;
    };
    const pick=()=>{const job=current(),svc=job?serviceOf(job,ROSTER_SERVICES):null,result=autoTeam(state,date,svc);form.querySelectorAll<HTMLInputElement>('[name=members]').forEach(c=>c.checked=result.people.some(p=>p.id===c.value));refresh();lead.value=result.people.find(p=>p.role==='Lead')?.id||'';refresh();form.querySelector('.auto-team-status')!.textContent=result.missing.length?'Cannot meet this job’s needs: '+result.missing.join(' ')+(result.warning?' '+result.warning+'.':''):result.warning?result.warning+'. Review the crew and choose Assign anyway to proceed.':'Suggested crew ready. Review members, Lead, vehicle and session before saving.';};
    const changeJob=()=>{const job=current(),svc=job?serviceOf(job,ROSTER_SERVICES):null; (form.elements.namedItem('name') as HTMLInputElement).value=job?'Team for '+job.customer_name.trim().split(/\s+/)[0]:'';(form.elements.namedItem('vehicle') as HTMLInputElement).value=['Minivan','Sprinter'].includes(needsOf(state,svc).equipment_notes)?needsOf(state,svc).equipment_notes:''; session.value=job?sessionOf(job)||'':'';form.querySelector('.auto-team-status')!.textContent='';refresh();};
    jobSelect.onchange=changeJob;session.onchange=refresh;lead.onchange=refresh;
    form.querySelectorAll<HTMLInputElement>('[name=members]').forEach(c=>c.onchange=()=>{form.querySelector('.auto-team-status')!.textContent='';refresh();});
    form.querySelector<HTMLButtonElement>('[data-auto-pick]')!.onclick=pick;
    changeJob();if(automatic)pick();
    form.onsubmit=e=>{e.preventDefault();void run(form,async()=>{const job=current();if(!job)throw new Error('Pick an unassigned job.');const f=new FormData(form);await createJobTeam(job,session.value as Session,String(f.get('name')),String(f.get('vehicle')),f.getAll('members').map(String),lead.value);el.close();await renderTeamUp();});};
  }catch(e){fail(e);}
}
