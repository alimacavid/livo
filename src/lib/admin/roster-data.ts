import {workerAvailability} from "../../../supabase/functions/_shared/team-schema";
import {validateLockDates,lockBatches,type BulkLockPlan} from "./bulk-lock";
import {lockScopeServices} from "./lock-scope";
import { db, demo, guard, load, updateBooking } from "./data";
import { DEFAULT_NEEDS, DEFAULT_SKILLS, ROSTER_SERVICES } from "./roster-catalog";
import {
  type DailyTeam,
  type ServiceNeeds,
  missingNeeds,
  trainingDateError,
  datePlus,
  eligibleTeam,
  mappedSession,
  occupiedSessions,
  oldEvening,
  type Person,
  type Roster,
  serviceLength,
  serviceOf,
  type Session,
  type SessionBlock,
  sessionOf,
} from "./roster-model";
import { type Booking, localParts } from "./model";
const KEY = "livo-admin-roster-v2";
async function rows(table: string, order: string) {
  const result: any[] = [];
  for (let start = 0;; start += 500) {
    let query = db.from(table).select("*");
    for (const column of order.split(",")) query = query.order(column);
    const { data, error } = await query.range(start, start + 499);
    if (error) {
      throw new Error(
        `Could not load ${table}. Review the new admin migrations. ${error.message}`,
      );
    }
    result.push(...data);
    if (data.length < 500) return result;
  }
}
export async function loadRoster(): Promise<Roster> {
  if (demo) {
    const saved = sessionStorage.getItem(KEY);
    if (saved) {
      const state = JSON.parse(saved) as Roster;
      if (!state.skills) { state.skills = structuredClone(DEFAULT_SKILLS); state.people.forEach(p => p.skills = [...new Set(p.skills.map(id => DEFAULT_SKILLS.find(s => s.services.includes(id))?.id || id))]); }
      state.needs ||= structuredClone(DEFAULT_NEEDS);
      state.service_lengths ||= {};
      state.blocks = state.blocks.filter((b) =>
        ["Morning", "Midday", "Afternoon"].includes(b.session)
      );
      state.people.forEach(p=>p.availability=workerAvailability(p.availability));
      return state;
    }
    const data = await load();
    const people: Person[] = data.staff.map((s) => ({
      ...s,
      role: ["manager", "supervisor"].includes(s.role) ? "Lead" : "Crew",
      photo_path: null,
      skills: [],
    }));
    const legacy = JSON.parse(
      sessionStorage.getItem("livo-demo-schedule") || "null",
    );
    const blocks: SessionBlock[] = [];
    for (const rule of legacy?.rules || []) {
      const session = mappedSession(rule.time_window);
      if (!session || (!rule.blocked && !rule.internal_note)) continue;
      const existing = blocks.find((b) =>
        b.date === rule.date && b.session === session
      );
      if (existing) {
        existing.blocked ||= rule.blocked;
        if (rule.internal_note) {
          existing.internal_note += "\n" + rule.internal_note;
        }
      } else {blocks.push({
          date: rule.date,
          scope: "all",
          team_id: null,
          session,
          blocked: rule.blocked,
          internal_note: rule.internal_note || "",
        });}
    }
    const state = {
      people,
      teams: [],
      daily: [],
      members: [],
      blocks,
      service_lengths: {},
      skills: structuredClone(DEFAULT_SKILLS),
      needs: structuredClone(DEFAULT_NEEDS),
    };
    saveDemo(state);
    return state;
  }
  if (!(await guard())) throw new Error("Admin session required.");
  const [people, skills, teams, daily, members, blocks, services, catalog, coverage, needs, required] =
    await Promise.all([
      rows("people", "id"),
      rows("person_skill_tags", "person_id,skill_id"),
      rows("teams", "id"),
      rows("daily_teams", "date,team_id"),
      rows("daily_team_members", "date,person_id"),
      rows("session_blocks", "date,scope,session"),
      rows("admin_services", "id"),
      rows("admin_skills", "id"),
      rows("skill_services", "skill_id,service_id"),
      rows("service_needs", "service_id"),
      rows("service_required_skills", "service_id,skill_id"),
    ]);
  // Private bucket; short-lived URLs are minted only with the admin JWT.
  const photos = people.filter((p) => p.photo_path);
  let urls: any[] = [];
  if (photos.length) {
    const result = await db.storage.from("admin-people-photos")
      .createSignedUrls(photos.map((p) => p.photo_path), 900);
    if (result.error) {
      throw new Error(
        "Could not load private person photos. " + result.error.message,
      );
    }
    urls = result.data || [];
  }
  return {
    people: people.map((p) => ({
      ...p,
      availability:workerAvailability(p.availability),
      skills: skills.filter((s) => s.person_id === p.id).map((s) =>
        s.skill_id
      ),
      training_dates: Object.fromEntries(skills.filter(s => s.person_id === p.id).map(s => [s.skill_id,s.trained_on])),
      photo_url: urls.find((u) => u.path === p.photo_path)?.signedUrl,
    })),
    teams,
    daily,
    members,
    blocks,
    needs: Object.fromEntries(needs.map(n => [n.service_id, {...n, required_skills: required.filter(s => s.service_id === n.service_id).map(s => s.skill_id)}])),
    skills: catalog.map(s => ({ ...s, services: coverage.filter(c => c.skill_id === s.id).map(c => c.service_id) })),
    service_lengths: Object.fromEntries(
      services.map((s) => [s.id, s.session_length]),
    ),
  };
}
function saveDemo(state: Roster) {
  sessionStorage.setItem(KEY, JSON.stringify(state));
}
async function rpc(name: string, args: Record<string, unknown>) {
  if (!(await guard())) throw new Error("Admin session required.");
  const { data, error } = await db.rpc(name, args);
  if (error) throw new Error(error.message);
  return data;
}
function validateDemo(state: Roster, jobs: Booking[]) {
  for (
    const job of jobs.filter((b) =>
      b.kind === "booking" && !["cancelled", "completed"].includes(b.status) &&
      b.team_id && !oldEvening(b) && b.visit_date >= localParts().date
    )
  ) {
    const team = state.daily.find((t) =>
      t.date === job.visit_date && t.team_id === job.team_id
    );
    const service = job.admin_service_id;
    // Existing blocks may coexist with jobs; changing roster still needs skills/lead.
    const unblocked = { ...state, blocks: [] };
    if (
      !team || !job.session ||
      !eligibleTeam(
        unblocked,
        team,
        sessionOf(job)!,
        service || null,
        jobs,
        job.id,
      )
    ) {
      throw new Error(
        "Reassign booked jobs before changing this team, Lead or skill.",
      );
    }
  }
}
export async function savePerson(person: Person, photo?: File) {
  if(person.status==='applicant')throw new Error('Review and approve the applicant first.');
  if (!person.id?.trim()) throw new Error("Person ID is missing. Reload People before saving.");
  for (const id of person.skills) { const message=trainingDateError(person.training_dates?.[id]); if(message) throw new Error(message); }
  const roster = await loadRoster(), awaitedSkills = roster.skills || DEFAULT_SKILLS;
  const previous = roster.people.find(p => p.id === person.id);
  person = {...person, training_dates:Object.fromEntries(person.skills.map(id => [id,person.training_dates?.[id] || previous?.training_dates?.[id] || null]))};
  if (
    photo &&
    (!["image/jpeg", "image/png", "image/webp"].includes(photo.type) ||
      photo.size > 5242880)
  ) throw new Error("Choose a JPG, PNG or WebP photo up to 5 MB.");
  if (person.skills.some((id) => !(awaitedSkills.some((s) => s.id === id)))) {
    throw new Error("Choose valid service skills.");
  }
  if (demo) {
    const state = await loadRoster();
    const updated = { ...person };
    if(!person.photo_path && !photo)delete updated.photo_url;
    if (photo) {
      updated.photo_path=person.id+'/demo-photo.jpg';
      updated.photo_url = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => resolve(String(reader.result));
        reader.onerror = reject;
        reader.readAsDataURL(photo);
      });
    }
    state.people = [...state.people.filter((p) => p.id !== person.id), updated];
    validateDemo(state, (await load()).bookings);
    saveDemo(state);
    const data = await load();
    const staff = data.staff.find((s) => s.id === person.id);
    const legacy = {
      id: person.id,
      name: person.name,
      phone: person.phone,
      role: person.role === "Lead" ? "supervisor" : "crew",
      active: person.active,
    };
    if (staff) Object.assign(staff, legacy);
    else data.staff.push(legacy);
    sessionStorage.setItem("livo-admin-demo", JSON.stringify(data));
    return;
  }
  const profile = {
    ...person,email:person.email||'',city:person.city||'',source:person.source||'livo_staff',availability:person.availability||{days:[],sessions:[]},has_vehicle:!!person.has_vehicle,has_drivers_license:!!person.has_drivers_license,
  };
  const oldPath=previous?.photo_path;
  await rpc("admin_save_team_person", {p_person:profile});
  const startDate=await db.from("people").update({available_from:person.available_from||null}).eq("id",person.id);
  if(startDate.error)throw new Error("Person saved, but available-from date could not be saved. "+startDate.error.message);
  if (photo) {
    const ext=photo.type==='image/png'?'png':photo.type==='image/webp'?'webp':'jpg';
    const path = `${person.id}/${crypto.randomUUID()}.${ext}`;
    await rpc("admin_prepare_team_photo",{p_person:person.id,p_path:path});
    const uploaded = await db.storage.from("admin-people-photos").upload(path,photo,{contentType:photo.type,upsert:false});
    if(uploaded.error)throw new Error("Person saved; photo upload failed. Retry to upload the photo. "+uploaded.error.message);
    try{await rpc("admin_save_team_person",{p_person:{...profile,photo_path:path}});person.photo_path=path;}
    catch(error){await db.storage.from("admin-people-photos").remove([path]);throw error;}
  }
  if(oldPath && oldPath!==person.photo_path){const removed=await db.storage.from("admin-people-photos").remove([oldPath]);if(removed.error)console.warn("Old private photo queued for maintenance cleanup.");}

}
export async function saveDailyTeam(
  date: string,
  id: string | null,
  name: string,
  vehicle: string,
) {
  if (!name.trim()) throw new Error("Enter a team name.");
  if (!demo) {
    return rpc("admin_save_daily_team", {
      p_date: date,
      p_team: id,
      p_name: name.trim(),
      p_vehicle: vehicle.trim(),
      p_capacity: 1,
    });
  }
  const state = await loadRoster(), team_id = id || crypto.randomUUID();
  state.teams = [...state.teams.filter((t) => t.id !== team_id), {
    id: team_id,
    name: name.trim(),
    vehicle,
    max_sessions_per_day: 3,
  }];
  const previous = state.daily.find((t) =>
    t.date === date && t.team_id === team_id
  );
  state.daily = [
    ...state.daily.filter((t) => t.date !== date || t.team_id !== team_id),
    {
      date,
      team_id,
      name: name.trim(),
      vehicle,
      lead_id: previous?.lead_id || null,
      lunch_start: previous?.lunch_start || "12:00",
    },
  ];
  validateDemo(state, (await load()).bookings);
  saveDemo(state);
  return team_id;
}
export async function movePerson(
  date: string,
  person: string,
  team: string | null,
) {
  if (!demo) {
    return rpc("admin_move_person", {
      p_date: date,
      p_person: person,
      p_team: team,
    });
  }
  const state = await loadRoster(),
    p = state.people.find((p) => p.id === person);
  if (team && !p?.active) {
    throw new Error("Only active people can join a team.");
  }
  for (const d of state.daily) {
    if (d.date === date && d.lead_id === person && d.team_id !== team) {
      d.lead_id = null;
    }
  }
  state.members = state.members.filter((m) =>
    m.date !== date || m.person_id !== person
  );
  if (team) {
    state.members.push({ date, team_id: team, person_id: person });
    const d = state.daily.find((d) => d.date === date && d.team_id === team)!;
    if (!d.lead_id && p?.role === "Lead") d.lead_id = person;
  }
  validateDemo(state, (await load()).bookings);
  saveDemo(state);
}
export async function setLead(date: string, team: string, lead: string | null) {
  if (!demo) {
    return rpc("admin_set_team_lead", {
      p_date: date,
      p_team: team,
      p_lead: lead,
    });
  }
  const state = await loadRoster();
  if (
    lead &&
    !state.people.some((p) =>
      p.id === lead && p.active && p.role === "Lead" &&
      state.members.some((m) =>
        m.date === date && m.person_id === lead && m.team_id === team
      )
    )
  ) throw new Error("Choose an active Lead in this team.");
  state.daily.find((d) => d.date === date && d.team_id === team)!.lead_id =
    lead;
  const data = await load();
  validateDemo(state, data.bookings);
  saveDemo(state);
  if (lead) {
    for (
      const job of data.bookings.filter((b) =>
        b.visit_date === date && b.team_id === team
      )
    ) await updateBooking(job.id, { crew_lead_id: lead });
  }
}
export async function removeDailyTeam(date: string, team: string) {
  if (!demo) {
    return rpc("admin_remove_daily_team", { p_date: date, p_team: team });
  }
  if (
    (await load()).bookings.some((b) =>
      b.visit_date === date && b.team_id === team
    )
  ) throw new Error("Unassign this day's jobs before removing the team.");
  const state = await loadRoster();
  state.daily = state.daily.filter((d) =>
    d.date !== date || d.team_id !== team
  );
  state.members = state.members.filter((m) =>
    m.date !== date || m.team_id !== team
  );
  state.blocks = state.blocks.filter((b) =>
    b.date !== date || b.team_id !== team
  );
  saveDemo(state);
}
export async function copyYesterday(date: string) {
  if (!demo) return rpc("admin_copy_yesterday", { p_date: date });
  const state = await loadRoster(), yesterday = datePlus(date, -1);
  if (state.daily.some((d) => d.date === date)) {
    throw new Error("Copy teams onto an empty day.");
  }
  const previous = state.daily.filter((d) => d.date === yesterday);
  if (!previous.length) throw new Error("Yesterday has no teams to copy.");
  state.members.push(
    ...state.members.filter((m) =>
      m.date === yesterday &&
      state.people.some((p) => p.id === m.person_id && p.active)
    ).map((m) => ({ ...m, date })),
  );
  state.daily.push(
    ...previous.map((d) => ({
      ...d,
      date,
      lead_id:
        state.people.some((p) =>
            p.id === d.lead_id && p.active && p.role === "Lead"
          )
          ? d.lead_id
          : null,
    })),
  );
  saveDemo(state);
}
export async function setBlocks(
  date: string,
  team: string | null,
  sessions: Session[],
  blocked: boolean,
  note?: string,
) {
  validateLockDates([date]);
  if (!demo) {
    return rpc("admin_set_session_blocks", {
      p_date: date,
      p_team: team,
      p_sessions: sessions,
      p_blocked: blocked,
      p_note: note ?? null,
    });
  }
  const state = await loadRoster(), scope = team || "all";
  for (const session of sessions) {
    const prev = state.blocks.find((b) =>
      b.date === date && b.scope === scope && b.session === session
    );
    state.blocks = [
      ...state.blocks.filter((b) =>
        b.date !== date || b.scope !== scope || b.session !== session
      ),
      {
        date,
        scope,
        team_id: team,
        session,
        blocked,
        internal_note: note ?? prev?.internal_note ?? "",
      },
    ];
  }
  saveDemo(state);
}
export async function assignJob(
  job: Booking,
  team: string | null,
  session: Session | null,
  service: string | null,
) {
  if (!demo) {
    return rpc("admin_assign_job", {
      p_booking: job.id,
      p_team: team,
      p_session: session,
      p_service: service,
    });
  }
  const state = await loadRoster(),
    data = await load(),
    daily = state.daily.find((d) =>
      d.date === job.visit_date && d.team_id === team
    );
  if (
    team &&
    (!daily || !session ||
      !eligibleTeam(state, daily, session, service, data.bookings, job.id))
  ) {
    throw new Error(
      "Choose a qualified team with an open session and active Lead.",
    );
  }
  await updateBooking(job.id, {
    team_id: team,
    session,
    admin_service_id: service,
    session_length: serviceLength(state, service),
    ...(sessionOf(job) !== session ? { scheduled_start_at: null } : {}),
    ...(daily?.lead_id ? { crew_lead_id: daily.lead_id } : {}),
  });
}

export async function saveServiceLength(service: string, length: number) {
  if (!Number.isInteger(length) || length < 1 || length > 3) {
    throw new Error("Choose 1, 2 or 3 sessions.");
  }
  if (!demo) {
    return rpc("admin_set_service_length", {
      p_service: service,
      p_length: length,
    });
  }
  const state = await loadRoster(), data = await load();
  state.service_lengths = { ...state.service_lengths, [service]: length };
  const today = localParts().date;
  const jobs = data.bookings.map((b) =>
    b.kind === "booking" && !["cancelled", "completed"].includes(b.status) &&
      b.visit_date >= today && serviceOf(b, ROSTER_SERVICES) === service
      ? { ...b, session_length: length }
      : b
  );
  validateDemo(state, jobs);
  saveDemo(state);
  for (const b of jobs) {
    if (
      b.session_length !==
        data.bookings.find((old) => old.id === b.id)?.session_length
    ) await updateBooking(b.id, { session_length: b.session_length });
  }
}
export async function saveLunch(date: string, team: string, start: string) {
  if (!/^12:(?:[0-2][0-9]|30)$/.test(start)) {
    throw new Error("Lunch must fit within 12:00–1:00 (start 12:00–12:30).");
  }
  if (!demo) {
    return rpc("admin_set_team_lunch", {
      p_date: date,
      p_team: team,
      p_start: start,
    });
  }
  const state = await loadRoster();
  const daily = state.daily.find((d) => d.date === date && d.team_id === team);
  if (!daily) throw new Error("Team not found for this date.");
  daily.lunch_start = start;
  saveDemo(state);
}

export async function saveSkill(id: string, name: string, services: string[]) {
  if (!name.trim()) throw new Error('Enter a skill name.');
  if (!demo) return rpc('admin_save_skill', { p_id: id, p_name: name.trim(), p_services: services });
  const state = await loadRoster();
  state.skills = [...(state.skills || []).filter(s => s.id !== id), { id, name: name.trim(), services }];
  validateDemo(state, (await load()).bookings); saveDemo(state);
}
export async function saveTeamPlan(date: string, team: string, name: string, vehicle: string, members: string[], lead: string) {
  if (!name.trim()) throw new Error('Enter a team name.');
  const state = await loadRoster();
  if (!members.includes(lead) || !state.people.some(p => p.id === lead && p.active && p.role === 'Lead')) throw new Error('Pick an active Lead from the selected members.');
  if (members.some(id => !state.people.some(p => p.id === id && p.active))) throw new Error('Choose active people only.');
  if (!demo) return rpc('admin_save_team_plan', { p_date: date, p_team: team, p_name: name.trim(), p_vehicle: vehicle, p_members: members, p_lead: lead });
  for (const d of state.daily) if (d.date === date && d.team_id !== team && members.includes(d.lead_id || '')) d.lead_id = null;
  state.members = state.members.filter(m => m.date !== date || (m.team_id !== team && !members.includes(m.person_id)));
  state.members.push(...members.map(person_id => ({date, team_id: team, person_id})));
  const old = state.daily.find(d => d.date === date && d.team_id === team);
  state.daily = [...state.daily.filter(d => d.date !== date || d.team_id !== team), {date, team_id:team, name:name.trim(), vehicle, lead_id:lead, lunch_start:old?.lunch_start || '12:00'}];
  state.teams = [...state.teams.filter(t => t.id !== team), {id:team,name:name.trim(),vehicle,max_sessions_per_day:3}];
  const data = await load(); validateDemo(state, data.bookings); saveDemo(state);
  for (const b of data.bookings.filter(b => b.visit_date === date && b.team_id === team)) await updateBooking(b.id, {crew_lead_id:lead});
}

export async function saveServiceNeeds(service: string, needs: ServiceNeeds) {
  if (!Number.isInteger(needs.crew_size) || needs.crew_size < 1 || needs.crew_size > 50) throw new Error('Crew size must be 1–50.');
  if (!demo) return rpc('admin_save_service_needs', {p_service:service,p_crew:needs.crew_size,p_skills:needs.required_skills,p_notes:needs.equipment_notes});
  const state = await loadRoster(); state.needs = {...state.needs,[service]:needs};
  validateDemo(state,(await load()).bookings); saveDemo(state);
}
export async function createJobTeam(job: Booking, session: Session, name: string, vehicle: string, members: string[], lead: string) {
  const state = await loadRoster(), service = serviceOf(job,ROSTER_SERVICES);
  if (!service) throw new Error('Review the booking service before building its team.');
  if (!name.trim()) throw new Error('Enter a team name.');
  const selected = state.people.filter(p => members.includes(p.id) && p.active);
  if (selected.length !== new Set(members).size || members.some(id => state.members.some(m => m.date === job.visit_date && m.person_id === id))) throw new Error('Choose active people who are not already in a team for this date.');
  const missing = missingNeeds(state,service,selected);
  if (missing.length) throw new Error(missing.join(' '));
  if (!selected.some(p => p.id === lead && p.role === 'Lead')) throw new Error('Pick an active Lead from the selected members.');
  const team = crypto.randomUUID(), daily = {date:job.visit_date,team_id:team,name,vehicle,lead_id:lead,lunch_start:'12:00'};
  const candidate = {...state, daily:[...state.daily,daily],members:[...state.members,...members.map(person_id => ({date:job.visit_date,team_id:team,person_id}))]};
  const data = await load(), current = data.bookings.find(b => b.id === job.id);
  if (!current || current.team_id || ['cancelled','completed'].includes(current.status) || current.kind !== 'booking' || current.visit_date !== job.visit_date) throw new Error('This job changed. Reload the planning board.');
  if (!eligibleTeam(candidate,daily,session,service,data.bookings,job.id)) throw new Error('Choose a qualified team and enough unblocked consecutive sessions.');
  if (!demo) return rpc('admin_create_job_team', {p_booking:job.id,p_date:job.visit_date,p_session:session,p_service:service,p_name:name.trim(),p_vehicle:vehicle,p_members:members,p_lead:lead});
  candidate.teams = [...candidate.teams,{id:team,name,vehicle,max_sessions_per_day:3}];
  // Validate everything before either demo state is saved.
  validateDemo(candidate,[...data.bookings.filter(b => b.id !== job.id),{...job,team_id:team,session,session_length:serviceLength(state,service),admin_service_id:service}]);
  saveDemo(candidate);
  await updateBooking(job.id,{team_id:team,session,session_length:serviceLength(state,service),admin_service_id:service,crew_lead_id:lead,...(sessionOf(job)!==session?{scheduled_start_at:null}:{})});
}

export async function setPersonActive(personId: string, active: boolean) {
  if (!personId?.trim()) throw new Error('Person ID is missing. Reload People before saving.');
  if (!demo) {
    if (!(await guard())) throw new Error('Admin session required.');
    const {error}=await db.from('people').update({active}).eq('id',personId).select('id').single();
    if (error) throw new Error(error.message);
    return;
  }
  const state=await loadRoster(), person=state.people.find(p=>p.id===personId);
  if(!person) throw new Error('Person not found. Reload People before saving.');
  if(active&&person.status==='applicant')throw new Error('Approve this applicant before activating them.');
  if(active&&person.source==='careers_page'&&!person.skills.some(id=>!trainingDateError(person.training_dates?.[id])))throw new Error('Add LIVO training dates before activating this person for jobs.');
  person.active=active;const data=await load();validateDemo(state,data.bookings);saveDemo(state);
  const staff=data.staff.find(p=>p.id===personId);if(staff)staff.active=active;
  sessionStorage.setItem('livo-admin-demo',JSON.stringify(data));
}

export async function setScheduleLocks(dates:string[],sessions:Session[],blocked:boolean,note?:string,service:string|null=null) {
 validateLockDates(dates);
 if(!dates.length || dates.length>7 || !sessions.length)throw new Error("Choose one day or week and at least one session.");
 if(note && note.length>50000)throw new Error("Keep the private note under 50,000 characters.");
 if(service?.startsWith("division:")){const services=lockScopeServices(service,ROSTER_SERVICES);if(!services.length)throw new Error("Choose a valid service group.");let saved=0;try{for(const id of services){await setScheduleLocks(dates,sessions,blocked,note,id);saved++;}}catch(error){throw new Error(saved+" service(s) updated. "+(error as Error).message);}return;}
 if(!demo && service) {
  try {return await rpc("admin_set_service_session_blocks",{p_dates:dates,p_sessions:sessions,p_service:service,p_blocked:blocked,p_note:note??null});}
  catch(error){const message=(error as Error).message;if(/schema cache|could not find.*function|does not exist/i.test(message))throw new Error("Service-only locking needs the new session-lock migration reviewed and applied by Claude. No service lock was saved.");throw error;}
 }
 if(!service){let saved=0;try{for(const date of dates){await setBlocks(date,null,sessions,blocked,note);saved++;}}catch(error){throw new Error(saved+" day(s) updated. "+(error as Error).message);}return;}
 const state=await loadRoster(),scope="service:"+service;
 for(const date of dates)for(const session of sessions){const previous=state.blocks.find(b=>b.date===date && b.scope===scope && b.session===session);state.blocks=state.blocks.filter(b=>b.date!==date || b.scope!==scope || b.session!==session);state.blocks.push({date,scope,team_id:null,service_id:service,session,blocked,internal_note:note??previous?.internal_note??""});}
 saveDemo(state);
}

export async function applyBulkLocks(plan:BulkLockPlan,blocked:boolean,onProgress?:(done:number,total:number)=>void){
 validateLockDates(plan.dates);
 const state=await loadRoster();
 const existingServices=[...new Set(state.blocks.filter(b=>plan.dates.includes(b.date)&&plan.sessions.includes(b.session)&&b.blocked&&b.service_id).map(b=>b.service_id!))];
 const scopes:(string|null)[]=plan.allServices?(blocked?[null]:[null,...existingServices]):plan.services;
 const batches=lockBatches(plan.dates,scopes);let complete=0;
 try{for(const batch of batches){onProgress?.(complete+1,batches.length);await setScheduleLocks(batch.dates,plan.sessions,blocked,blocked?plan.note:undefined,batch.service);complete++;}}
 catch(error){throw new Error(complete+" of "+batches.length+" batches saved. "+(error as Error).message+" Reload the schedule before retrying.");}
 return complete;
}
