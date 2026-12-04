import { localParts, type Booking } from "./model.ts";
export const SESSIONS = ["Morning", "Midday", "Afternoon"] as const;
export type Session = typeof SESSIONS[number];
export type Service = {
  id: string;
  name: string;
  division: string;
  division_name: string;
  slug: string;
};
export type Skill = { id: string; name: string; services: string[] };
export type ServiceNeeds = { crew_size: number; required_skills: string[]; equipment_notes: string };
export type Person = {
  email?: string;
  city?: string;
  status?: 'staff' | 'applicant';
  source?: 'livo_staff' | 'careers_page' | 'vorx';
  available_from?: string | null;
  availability?: {days:string[];sessions:string[]};
  has_vehicle?: boolean;
  has_drivers_license?: boolean;
  claimed_skills?: string[];
  id: string;
  name: string;
  phone: string;
  role: "Lead" | "Crew";
  active: boolean;
  photo_path: string | null;
  photo_url?: string;
  skills: string[];
  training_dates?: Record<string, string | null>;
};
export type Team = {
  id: string;
  name: string;
  vehicle: string;
  max_sessions_per_day?: number;
};
export type DailyTeam = {
  date: string;
  team_id: string;
  name: string;
  vehicle: string;
  lead_id: string | null;
  lunch_start?: string;
};
export type Member = { date: string; person_id: string; team_id: string };
export type SessionBlock = {
  service_id?: string | null;
  date: string;
  scope: string;
  team_id: string | null;
  session: Session;
  blocked: boolean;
  internal_note: string;
};
export type Roster = {
  people: Person[];
  teams: Team[];
  daily: DailyTeam[];
  members: Member[];
  blocks: SessionBlock[];
  skills?: Skill[];
  needs?: Record<string, ServiceNeeds>;
  service_lengths?: Record<string, number>;
};
export function mappedSession(window: string): Session | null {
  if (SESSIONS.includes(window as Session)) return window as Session;
  return ({
    "Early Turnover": "Morning",
    "Standard Turnover": "Midday",
    "Late Turnover": "Afternoon",
  } as Record<string, Session>)[window] || null;
}
export function validTrainingDate(value: unknown): value is string {
  if (typeof value !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(value + 'T12:00:00Z');
  return Number.isFinite(+date) && date.toISOString().slice(0,10) === value;
}
export function trainingDateError(value: unknown, today = localParts().date) {
  if (value == null || value === '') return 'Trained on is required for every ticked skill.';
  if (!validTrainingDate(value)) return 'Enter a complete, real Trained on date.';
  if (value < '2020-01-01') return 'Trained on cannot be before 2020-01-01.';
  if (value > today) return 'Trained on cannot be in the future.';
  return '';
}
export function sessionOf(job: Booking): Session | null {
  const session = job.session === undefined
    ? mappedSession(job.visit_time)
    : job.session;
  return SESSIONS.includes(session as Session) ? session as Session : null;
}
export function oldEvening(job: Booking) {
  return job.session === "Evening" ||
    (!sessionOf(job) && job.visit_time === "Evening");
}
export function sessionLabel(job: Booking) {
  return oldEvening(job) ? "Evening (old)" : sessionOf(job) || "Needs a time";
}
export function occupiedSessions(job: Booking): Session[] {
  const start = sessionOf(job),
    index = SESSIONS.indexOf(start as Session),
    length = job.session_length ?? 1;
  return index < 0 || index + length > SESSIONS.length
    ? []
    : SESSIONS.slice(index, index + length);
}
export function serviceLength(state: Roster, service: string | null) {
  return service ? state.service_lengths?.[service] ?? 1 : 1;
}
export function lunchLabel(start = "12:00") {
  const [hour, minute] = start.slice(0, 5).split(":").map(Number),
    from = hour * 60 + minute,
    to = from + 30;
  const fmt = (n: number) =>
    `${Math.floor(n / 60)}:${String(n % 60).padStart(2, "0")}`;
  return `${fmt(from)}–${fmt(to)}`;
}
export function serviceOf(job: Booking, catalog: Service[]): string | null {
  if (
    job.admin_service_id && catalog.some((s) => s.id === job.admin_service_id)
  ) return job.admin_service_id;
  const exact = catalog.find((s) =>
    s.division === job.division && s.slug === job.sub_service
  );
  if (exact) return exact.id;
  const items = Array.isArray(job.items) ? job.items : [];
  const matches = catalog.filter((s) =>
    items.some((i) => i.group === s.name || i.svcName === s.name)
  );
  if (matches.length === 1) return matches[0].id;
  const division = catalog.filter((s) =>
    s.division === job.division ||
    items.some((i) => i.svcName === s.division_name)
  );
  return division.length === 1 ? division[0].id : null;
}
export function membersOf(state: Roster, team: DailyTeam) {
  return state.members.filter((m) =>
    m.date === team.date && m.team_id === team.team_id
  ).flatMap((m) => state.people.filter((p) => p.id === m.person_id));
}
export function teamSkills(state: Roster, team: DailyTeam) {
  return [
    ...new Set(
      membersOf(state, team).filter((p) => p.active).flatMap((p) => p.skills),
    ),
  ];
}
export function teamServices(state: Roster, team: DailyTeam) {
  return [...new Set(teamSkills(state, team).flatMap(id => state.skills ? state.skills.find(s => s.id === id)?.services || [] : [id]))];
}
export function assignmentReason(state: Roster, team: DailyTeam, session: Session, service: string | null, jobs: Booking[], except?: string) {
  if (!service) return "Review the booking service first.";
  if (!membersOf(state, team).some(p => p.id === team.lead_id && p.active && p.role === "Lead")) return "This team needs an active Lead.";
  if (!teamServices(state, team).includes(service)) return "This team does not have the skill for this service.";
  const missing = missingNeeds(state, service, membersOf(state, team));
  if (missing.length) return missing.join(' ');
  const length = serviceLength(state, service), start = SESSIONS.indexOf(session), span = SESSIONS.slice(start, start + length);
  if (start < 0 || span.length !== length) return "This job needs more consecutive sessions than remain today.";
  if (span.some(s => teamBlocked(state, team.date, team.team_id, s, service))) return "A required session is blocked.";
  if (span.some(s => teamJobs(jobs, team.date, team.team_id, s, except).length)) return "This team already has a job in a required session.";
  return "";
}
export function teamBlocked(
  state: Roster,
  date: string,
  team: string,
  session: Session,
  service?: string | null,
) {
  return state.blocks.some((b) =>
    b.date === date && b.session === session && b.blocked &&
    (!b.service_id || b.service_id === service) &&
    (b.team_id === null || b.team_id === team)
  );
}
export function teamJobs(
  jobs: Booking[],
  date: string,
  team: string,
  session: Session,
  except?: string,
) {
  return jobs.filter((b) =>
    b.id !== except && b.kind === "booking" && b.status !== "cancelled" &&
    b.visit_date === date && b.team_id === team &&
    occupiedSessions(b).includes(session)
  );
}
export function eligibleTeam(
  state: Roster,
  team: DailyTeam,
  session: Session,
  service: string | null,
  jobs: Booking[],
  except?: string,
) {
  const lead = membersOf(state, team).find((p) =>
    p.id === team.lead_id && p.active && p.role === "Lead"
  );
  const start = SESSIONS.indexOf(session),
    length = serviceLength(state, service),
    span = SESSIONS.slice(start, start + length);
  return !!service && !!lead && start >= 0 && span.length === length &&
    teamServices(state, team).includes(service) &&
    missingNeeds(state, service, membersOf(state, team)).length === 0 &&
    span.every((s) =>
      !teamBlocked(state, team.date, team.team_id, s, service) &&
      teamJobs(jobs, team.date, team.team_id, s, except).length === 0
    );
}
export function needsOf(state: Roster, service: string | null): ServiceNeeds {
  return (service && state.needs?.[service]) || {crew_size:1,required_skills:[],equipment_notes:''};
}
export function crewWarning(state: Roster, service: string | null, people: Person[]) {
  const shortage = Math.max(0, needsOf(state, service).crew_size - people.filter(p => p.active).length);
  return shortage ? `${shortage} more ${shortage === 1 ? 'person' : 'people'} recommended` : '';
}
export function missingNeeds(state: Roster, service: string | null, people: Person[]) {
  const needs = needsOf(state, service), active = people.filter(p => p.active), skills = new Set(active.flatMap(p => p.skills));
  const missing: string[] = [];

  for (const id of needs.required_skills) if (!skills.has(id)) missing.push(`${state.skills?.find(s => s.id === id)?.name || id} missing.`);
  if (!active.some(p => p.role === 'Lead')) missing.push('Active Lead missing.');
  return missing;
}
// Exact skill-cover search, then fill the remaining minimum crew positions.
// Suggestions never move a person out of another dated team or write data.
export function autoTeam(state: Roster, date: string, service: string | null) {
  const available = state.people.filter(p => p.active && !state.members.some(m => m.date === date && m.person_id === p.id)).sort((a,b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
  if (!service) return {people:[] as Person[],missing:['Review the booking service first.'],warning:''};
  const needs = needsOf(state, service), required = needs.required_skills;
  const leadBit = 1n << BigInt(required.length), serviceBit = leadBit << 1n, full = (serviceBit << 1n)-1n;
  const masks = available.map(p => required.reduce((mask,id,i) => p.skills.includes(id) ? mask | (1n << BigInt(i)) : mask, 0n) | (p.role === 'Lead' ? leadBit : 0n) | (p.skills.some(id => state.skills ? state.skills.find(s => s.id === id)?.services.includes(service) : id === service) ? serviceBit : 0n));
  const choices = new Map<bigint, number[]>([[0n,[]]]);
  available.forEach((_,i) => { for (const [mask,selected] of [...choices]) { const next=mask | masks[i], previous=choices.get(next); if (!previous || previous.length > selected.length+1) choices.set(next,[...selected,i]); } });
  const found=choices.get(full);
  const selected = found ? found.map(i => available[i]) : [...available];
  for (const p of available) if (selected.length < needs.crew_size && !selected.includes(p)) selected.push(p);
  const missing = missingNeeds(state, service, selected);
  if (!available.some(p => p.skills.some(id => state.skills ? state.skills.find(s => s.id === id)?.services.includes(service) : id === service))) missing.push('Service coverage missing.');
  return {people:selected,missing,warning:crewWarning(state,service,selected)};
}
export function daysWorked(state: Roster, person: string, today: string) {
  return new Set(
    state.members.filter((m) => m.person_id === person && m.date <= today).map(
      (m) => m.date,
    ),
  ).size;
}
export function datePlus(date: string, days: number) {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}
export function monday(date: string) {
  return datePlus(date, -((new Date(date + "T12:00:00Z").getUTCDay() + 6) % 7));
}
