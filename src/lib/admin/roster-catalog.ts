import { DIVISIONS } from "../../data/services";
import { type Service, SESSIONS } from "./roster-model";
export const ROSTER_SERVICES: Service[] = DIVISIONS.flatMap((d) =>
  d.subs.filter((s) => !s.draft).map((s) => ({
    id: `${d.id}/${s.slug}`,
    name: s.name,
    division: d.id,
    division_name: d.name,
    slug: s.slug,
  }))
);
// Admin operating sessions. Public catalogue hours are intentionally untouched.
export const SESSION_HOURS = {
  Morning: "8:00–10:30 am",
  Midday: "11:00 am–2:00 pm",
  Afternoon: "2:30–5:00 pm",
} as Record<typeof SESSIONS[number], string>;
