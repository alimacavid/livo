import type { Booking } from "./model.ts";
export const SESSIONS = ["Morning", "Midday", "Afternoon", "Evening"] as const;
export type Session = typeof SESSIONS[number];
export type Service = {
  id: string;
  name: string;
  division: string;
  division_name: string;
  slug: string;
};
export type Person = {
  id: string;
  name: string;
  phone: string;
  role: "Lead" | "Crew";
  active: boolean;
  photo_path: string | null;
  photo_url?: string;
  skills: string[];
};
export type Team = {
  id: string;
  name: string;
  vehicle: string;
  max_jobs_per_session: number;
};
export type DailyTeam = {
  date: string;
  team_id: string;
  name: string;
  vehicle: string;
  lead_id: string | null;
};
export type Member = { date: string; person_id: string; team_id: string };
export type SessionBlock = {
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
};
export function mappedSession(window: string): Session | null {
  if (SESSIONS.includes(window as Session)) return window as Session;
  return ({
    "Early Turnover": "Morning",
    "Standard Turnover": "Midday",
    "Late Turnover": "Afternoon",
  } as Record<string, Session>)[window] || null;
}
export function sessionOf(job: Booking): Session | null {
  // An explicitly cleared session stays cleared; old fixtures may lack the column.
  return job.session === undefined
    ? mappedSession(job.visit_time)
    : job.session;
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
export function teamBlocked(
  state: Roster,
  date: string,
  team: string,
  session: Session,
) {
  return state.blocks.some((b) =>
    b.date === date && b.session === session && b.blocked &&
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
    b.visit_date === date && b.team_id === team && sessionOf(b) === session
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
  const capacity =
    state.teams.find((t) => t.id === team.team_id)?.max_jobs_per_session ?? 1;
  return !!service && !!lead && teamSkills(state, team).includes(service) &&
    !teamBlocked(state, team.date, team.team_id, session) &&
    teamJobs(jobs, team.date, team.team_id, session, except).length < capacity;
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
