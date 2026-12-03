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
export const SESSION_HOURS = Object.fromEntries(
  SESSIONS.map((session) => [
    session,
    session === "Evening"
      ? "5:00 – 8:00 pm"
      : DIVISIONS.flatMap((d) => d.times).find((t) => t.id === session)?.sub ||
        "Hours to confirm",
  ]),
) as Record<typeof SESSIONS[number], string>;
